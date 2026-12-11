/**
 * POST /api/shop/checkout
 *
 * Creates a Stripe Checkout session for one digital product.
 *  - automatic tax (Stripe Tax) so the correct tax is charged by location,
 *  - promotion codes enabled so discount codes can be entered at checkout,
 *  - the ProductOrder is created first (pending) so the webhook can finalize it.
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { prisma } from "@/lib/db/client";

export const dynamic = "force-dynamic";

const BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://openreply-zeta-ruby.vercel.app";

export async function POST(request: NextRequest) {
  try {
    const { slug, email } = await request.json();
    if (!slug) {
      return NextResponse.json({ error: "Missing product." }, { status: 400 });
    }

    const product = await prisma.product.findUnique({ where: { slug } });
    if (!product || !product.isActive) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    // Record the order before redirecting so a failed checkout is traceable.
    const order = await prisma.productOrder.create({
      data: {
        productId: product.id,
        email: typeof email === "string" ? email.trim().toLowerCase() : "",
        amountCents: product.priceCents,
        currency: product.currency,
        status: "pending",
      },
    });

    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      console.log("[Shop checkout] STRIPE_SECRET_KEY not set — order left pending.");
      return NextResponse.json({
        ok: true,
        pending: true,
        orderId: order.id,
        message: "Payments are being configured. Please try again shortly.",
      });
    }

    const stripe = new Stripe(stripeKey);

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: product.currency,
            unit_amount: product.priceCents,
            product_data: {
              name: product.name,
              description: product.description ?? undefined,
              // Stripe Tax product code (digital goods).
              tax_code: product.taxCode ?? undefined,
            },
          },
        },
      ],
      // Stripe Tax: calculate the correct tax for the customer's location.
      automatic_tax: { enabled: true },
      // Let the customer enter a discount/promotion code at checkout.
      allow_promotion_codes: true,
      customer_email:
        typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
          ? email.trim().toLowerCase()
          : undefined,
      metadata: {
        orderId: order.id,
        productSlug: product.slug,
      },
      success_url: `${BASE_URL}/shop/success?order=${order.id}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${BASE_URL}/shop?canceled=1`,
    });

    await prisma.productOrder.update({
      where: { id: order.id },
      data: { providerId: session.id, status: "pending" },
    });

    return NextResponse.json({ ok: true, url: session.url, orderId: order.id });
  } catch (e: any) {
    console.log("[Shop checkout] Error:", e.message);
    return NextResponse.json(
      { error: "Could not start checkout. Please try again." },
      { status: 500 }
    );
  }
}
