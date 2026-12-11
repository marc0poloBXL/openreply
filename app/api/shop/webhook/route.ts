/**
 * POST /api/shop/webhook
 *
 * Receives Stripe `checkout.session.completed` events for shop purchases.
 * Verifies the signature with STRIPE_WEBHOOK_SECRET (raw body), flips the
 * ProductOrder to paid, issues a one-time expiring download token, and emails
 * the customer their download link. Idempotent: a replayed event for an order
 * that is already paid is a no-op.
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import crypto from "crypto";
import { prisma } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";

export const dynamic = "force-dynamic";

const BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://openreply-zeta-ruby.vercel.app";

const TOKEN_TTL_HOURS = 24 * 7; // download link valid for 7 days

async function fulfillOrder(orderId: string, sessionId: string) {
  const order = await prisma.productOrder.findUnique({
    where: { id: orderId },
    include: { product: true },
  });
  if (!order) {
    console.log("[Shop webhook] order not found:", orderId);
    return;
  }
  if (order.status === "paid" && order.downloadToken) {
    return; // already fulfilled (idempotent)
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + TOKEN_TTL_HOURS * 3600 * 1000);

  await prisma.productOrder.update({
    where: { id: order.id },
    data: {
      status: "paid",
      providerId: sessionId,
      downloadToken: token,
      downloadExpiresAt: expiresAt,
    },
  });

  const downloadUrl = `${BASE_URL}/api/shop/download?token=${token}`;

  const html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f5f0e8;padding:24px">
    <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:28px 24px">
      <h1 style="font-family:Georgia,serif;font-size:22px;margin:0 0 8px">Thank you 🌿</h1>
      <p style="color:#444">Your purchase of <strong>${order.product.name}</strong> is confirmed.</p>
      <p style="margin:24px 0">
        <a href="${downloadUrl}" style="background:#b8860b;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">Download your file</a>
      </p>
      <p style="color:#777;font-size:13px">This link is personal and expires in 7 days. If it stops working, contact us and we'll resend it.</p>
    </div>
  </body></html>`;

  const emailSent = order.email
    ? await sendEmail({
        to: order.email,
        subject: `Your download: ${order.product.name}`,
        html,
      })
    : false;

  await prisma.productOrder.update({
    where: { id: order.id },
    data: { emailSent },
  });

  console.log(
    `[Shop webhook] fulfilled order ${order.id} (${order.product.slug}) emailSent=${emailSent}`
  );
}

export async function POST(request: NextRequest) {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeKey || !webhookSecret) {
    return NextResponse.json({ received: true, skipped: "not configured" });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const rawBody = await request.text();
  const stripe = new Stripe(stripeKey);

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const orderId = session.metadata?.orderId;
    if (orderId) {
      try {
        await fulfillOrder(orderId, session.id);
      } catch (e: any) {
        console.log("[Shop webhook] fulfillment failed:", e.message);
        return NextResponse.json({ error: "Fulfillment failed" }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ received: true });
}
