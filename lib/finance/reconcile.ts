/**
 * Financial reconciliation agent.
 *
 * Reads every shop order (ProductOrder) and chart payment (Payment), then flags
 * anything that looks inconsistent so money and fulfillment can be trusted:
 *
 *  - stale pending orders (checkout started, never paid / webhook missed)
 *  - paid orders with no download token (fulfillment broke)
 *  - paid orders with no email (can't deliver)
 *  - line-item amount mismatches
 *  - (when STRIPE_SECRET_KEY is set) a live Stripe check that each paid order
 *    really was paid and for the expected amount.
 *
 * It never mutates data — it only reports.
 */

import Stripe from "stripe";
import { prisma } from "@/lib/db/client";

const STALE_PENDING_HOURS = 2;

export type IssueSeverity = "warning" | "error";

export interface FinanceIssue {
  kind: string;
  severity: IssueSeverity;
  entity: "ProductOrder" | "Payment";
  id: string;
  label: string;
  detail: string;
}

export interface FinanceOrderRow {
  id: string;
  label: string;
  productSlug: string | null;
  email: string;
  amountCents: number;
  status: string;
  createdAt: string;
  emailSent: boolean;
  hasToken: boolean;
}

export interface FinanceReport {
  generatedAt: string;
  stripeChecked: boolean;
  totals: {
    shopOrders: number;
    shopPaid: number;
    shopPending: number;
    chartPayments: number;
    chartPaid: number;
    chartPending: number;
    revenueCents: number;
  };
  issues: FinanceIssue[];
  orders: FinanceOrderRow[];
}

export async function reconcileFinances(): Promise<FinanceReport> {
  const now = Date.now();
  const issues: FinanceIssue[] = [];

  const orders = await prisma.productOrder.findMany({
    include: { product: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const payments = await prisma.payment.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  for (const o of orders) {
    const label = `${o.product.name} (${o.email || "no email"})`;
    const ageH = (now - o.createdAt.getTime()) / 3_600_000;

    if (o.status === "paid" && !o.downloadToken) {
      issues.push({
        kind: "paid_without_token",
        severity: "error",
        entity: "ProductOrder",
        id: o.id,
        label,
        detail: `Paid ${ageH.toFixed(1)}h ago but no download token was issued.`,
      });
    }
    if (o.status === "paid" && !o.email) {
      issues.push({
        kind: "missing_email",
        severity: "warning",
        entity: "ProductOrder",
        id: o.id,
        label,
        detail: "Paid order has no email address — delivery may have failed silently.",
      });
    }
    if (o.status === "pending" && ageH > STALE_PENDING_HOURS) {
      issues.push({
        kind: "stale_pending",
        severity: "warning",
        entity: "ProductOrder",
        id: o.id,
        label,
        detail: `Pending for ${ageH.toFixed(1)}h (checkout abandoned or webhook missed).`,
      });
    }
    if (o.amountCents !== o.product.priceCents) {
      issues.push({
        kind: "amount_mismatch",
        severity: "warning",
        entity: "ProductOrder",
        id: o.id,
        label,
        detail: `Order amount ${o.amountCents}¢ differs from current product price ${o.product.priceCents}¢.`,
      });
    }
  }

  for (const p of payments) {
    const label = `Chart payment ${p.id.slice(-6)}`;
    const ageH = (now - p.createdAt.getTime()) / 3_600_000;
    if (p.status === "pending" && ageH > STALE_PENDING_HOURS) {
      issues.push({
        kind: "stale_pending",
        severity: "warning",
        entity: "Payment",
        id: p.id,
        label,
        detail: `Pending for ${ageH.toFixed(1)}h (checkout abandoned or webhook missed).`,
      });
    }
    if (p.status === "paid" && !p.readingId) {
      issues.push({
        kind: "paid_without_reading",
        severity: "error",
        entity: "Payment",
        id: p.id,
        label,
        detail: "Paid but no reading was generated.",
      });
    }
  }

  // Live Stripe verification (only when configured).
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  let stripeChecked = false;
  if (stripeKey) {
    stripeChecked = true;
    const stripe = new Stripe(stripeKey);
    for (const o of orders.filter((o) => o.status === "paid" && o.providerId)) {
      try {
        const session = await stripe.checkout.sessions.retrieve(o.providerId!);
        const stripePaid = session.payment_status === "paid";
        if (!stripePaid) {
          issues.push({
            kind: "stripe_not_paid",
            severity: "error",
            entity: "ProductOrder",
            id: o.id,
            label: `${o.product.name}`,
            detail: `DB says paid but Stripe session reports "${session.payment_status}".`,
          });
        }
        if (session.amount_subtotal !== null && session.amount_subtotal !== o.amountCents) {
          issues.push({
            kind: "stripe_amount_mismatch",
            severity: "error",
            entity: "ProductOrder",
            id: o.id,
            label: `${o.product.name}`,
            detail: `Stripe subtotal ${session.amount_subtotal}¢ vs order ${o.amountCents}¢.`,
          });
        }
      } catch (e: any) {
        issues.push({
          kind: "stripe_verify_failed",
          severity: "warning",
          entity: "ProductOrder",
          id: o.id,
          label: `${o.product.name}`,
          detail: `Could not verify with Stripe: ${e.message}`,
        });
      }
    }
  }

  const shopPaid = orders.filter((o) => o.status === "paid");
  const chartPaid = payments.filter((p) => p.status === "paid");
  const revenueCents =
    shopPaid.reduce((s, o) => s + o.amountCents, 0) +
    chartPaid.reduce((s, p) => s + p.amountCents, 0);

  return {
    generatedAt: new Date().toISOString(),
    stripeChecked,
    totals: {
      shopOrders: orders.length,
      shopPaid: shopPaid.length,
      shopPending: orders.filter((o) => o.status === "pending").length,
      chartPayments: payments.length,
      chartPaid: chartPaid.length,
      chartPending: payments.filter((p) => p.status === "pending").length,
      revenueCents,
    },
    issues,
    orders: orders.slice(0, 50).map((o) => ({
      id: o.id,
      label: o.product.name,
      productSlug: o.product?.slug ?? null,
      email: o.email,
      amountCents: o.amountCents,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
      emailSent: o.emailSent,
      hasToken: Boolean(o.downloadToken),
    })),
  };
}
