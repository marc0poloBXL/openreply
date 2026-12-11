"use client";

import { useEffect, useState } from "react";

interface Product {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
}

export default function ShopPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [buying, setBuying] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [showEmail, setShowEmail] = useState(false);

  useEffect(() => {
    fetch("/api/shop/products")
      .then((r) => r.json())
      .then((d) => setProducts(d.products ?? []))
      .catch(() => setError("Could not load products."))
      .finally(() => setLoading(false));
  }, []);

  async function buy(slug: string) {
    setBuying(slug);
    setError("");
    try {
      const resp = await fetch("/api/shop/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, email: email.trim() || undefined }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Checkout failed.");
      if (data.url) {
        window.location.href = data.url;
      } else {
        setError(data.message || "Checkout is not configured yet.");
      }
    } catch (e: any) {
      setError(e.message || "Something went wrong.");
    } finally {
      setBuying(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#f5f0e8] text-[#2c2a26]">
      <div className="mx-auto max-w-3xl px-5 py-12">
        <header className="mb-10 text-center">
          <p className="text-sm uppercase tracking-[0.2em] text-[#8a8176]">Stoic Zodiac</p>
          <h1 className="mt-2 font-serif text-3xl font-bold sm:text-4xl">The Shop</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#6b6156]">
            Printable practices and keepsakes. Personal reflection — not predictions, and never
            a substitute for professional advice.
          </p>
        </header>

        {/* Optional email pre-fill */}
        <div className="mb-6 rounded-xl bg-white/70 p-4">
          {showEmail ? (
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your@email.com (for your download)"
              className="w-full rounded-lg border border-[#ddd5c7] px-3 py-2 text-sm outline-none focus:border-[#b8860b]"
            />
          ) : (
            <button
              onClick={() => setShowEmail(true)}
              className="text-sm text-[#8a8176] underline"
            >
              Add your email for the download link (optional)
            </button>
          )}
        </div>

        {error && (
          <p className="mb-6 rounded-lg bg-[#fee] px-4 py-3 text-sm text-[#c00]">{error}</p>
        )}

        {loading ? (
          <p className="py-16 text-center text-[#8a8176]">Loading products…</p>
        ) : (
          <div className="space-y-4">
            {products.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-4 rounded-xl bg-white p-5 shadow-sm sm:flex-row sm:items-center"
              >
                <div>
                  <h2 className="font-serif text-lg font-semibold">{p.name}</h2>
                  <p className="mt-1 max-w-lg text-sm leading-relaxed text-[#6b6156]">
                    {p.description}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="mb-2 text-xl font-semibold">
                    ${(p.priceCents / 100).toFixed(2)}
                  </p>
                  <button
                    onClick={() => buy(p.slug)}
                    disabled={buying === p.slug}
                    className="rounded-lg bg-[#b8860b] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#a07808] disabled:opacity-50"
                  >
                    {buying === p.slug ? "Starting…" : "Buy now"}
                  </button>
                </div>
              </div>
            ))}
            {products.length === 0 && (
              <p className="py-16 text-center text-[#8a8176]">No products available yet.</p>
            )}
          </div>
        )}

        <footer className="mt-10 text-center text-xs text-[#8a8176]">
          Payments are processed securely by Stripe. Discount codes can be entered at checkout.
        </footer>
      </div>
    </div>
  );
}
