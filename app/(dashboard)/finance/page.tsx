"use client";

/**
 * Finance dashboard — runs the reconciliation agent and shows:
 *  - revenue + order/payment totals,
 *  - issues flagged by the agent (stale pending, paid-without-token, Stripe mismatches…),
 *  - the recent shop orders.
 *
 * Read-only: it never mutates financial data.
 */

import { useCallback, useEffect, useState } from "react";

interface Issue {
  kind: string;
  severity: "warning" | "error";
  entity: string;
  id: string;
  label: string;
  detail: string;
}

interface OrderRow {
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

interface Report {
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
  issues: Issue[];
  orders: OrderRow[];
}

const STATUS_BADGE: Record<string, string> = {
  paid: "bg-green-100 text-green-700",
  pending: "bg-amber-100 text-amber-700",
  refunded: "bg-gray-200 text-gray-700",
  failed: "bg-red-100 text-red-700",
};

export default function FinancePage() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch("/api/finance/reconcile");
      const d = await r.json();
      if (!r.ok || !d.success) throw new Error(d.error || "Could not load report.");
      setReport(d.report);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Finance & Reconciliation</h1>
          <p className="text-sm text-muted">
            Verifies every order and payment looks consistent with Stripe.
          </p>
        </div>
        <button
          onClick={() => void load()}
          disabled={loading}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {loading ? "Checking…" : "Re-run check"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {report && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Revenue (paid)" value={`$${(report.totals.revenueCents / 100).toFixed(2)}`} />
            <Stat label="Shop orders" value={`${report.totals.shopPaid} paid / ${report.totals.shopOrders} total`} />
            <Stat label="Chart payments" value={`${report.totals.chartPaid} paid / ${report.totals.chartPayments} total`} />
            <Stat
              label="Issues"
              value={String(report.issues.length)}
              tone={report.issues.length ? "bad" : "good"}
            />
          </div>

          {!report.stripeChecked && (
            <p className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-700">
              ST stripe key not configured — only internal checks ran (no live Stripe verification).
            </p>
          )}

          <section>
            <h2 className="mb-3 text-lg font-semibold">Issues</h2>
            {report.issues.length === 0 ? (
              <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                ✓ No issues found — every order and payment looks consistent.
              </p>
            ) : (
              <ul className="space-y-2">
                {report.issues.map((i) => (
                  <li
                    key={`${i.entity}-${i.id}-${i.kind}`}
                    className={`rounded-xl border px-4 py-3 text-sm ${
                      i.severity === "error"
                        ? "border-red-200 bg-red-50"
                        : "border-amber-200 bg-amber-50"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold ${
                          i.severity === "error"
                            ? "bg-red-200 text-red-800"
                            : "bg-amber-200 text-amber-800"
                        }`}
                      >
                        {i.severity}
                      </span>
                      <span className="font-semibold">{i.kind.replace(/_/g, " ")}</span>
                      <span className="text-muted">· {i.entity}</span>
                      <span className="text-muted">· {i.label}</span>
                    </div>
                    <p className="mt-1 text-muted">{i.detail}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold">Recent shop orders</h2>
            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="min-w-full text-sm">
                <thead className="bg-surface text-left text-xs uppercase text-muted">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Delivered</th>
                    <th className="px-4 py-3">When</th>
                  </tr>
                </thead>
                <tbody>
                  {report.orders.map((o) => (
                    <tr key={o.id} className="border-t border-border">
                      <td className="px-4 py-3 font-medium">{o.label}</td>
                      <td className="px-4 py-3 text-muted">{o.email || "—"}</td>
                      <td className="px-4 py-3">${(o.amountCents / 100).toFixed(2)}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE[o.status] ?? "bg-gray-200 text-gray-700"}`}>
                          {o.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {o.emailSent ? "✓ email" : "—"}
                        {o.hasToken ? " ✓ link" : ""}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {new Date(o.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {report.orders.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-muted">
                        No orders yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <p className="text-xs text-muted">
            Report generated {new Date(report.generatedAt).toLocaleString()}.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p
        className={`mt-1 text-xl font-bold ${
          tone === "bad" ? "text-red-600" : tone === "good" ? "text-green-600" : "text-foreground"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
