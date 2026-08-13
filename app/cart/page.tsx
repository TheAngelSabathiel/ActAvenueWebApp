"use client";

import { useState } from "react";
import Link from "next/link";
import { useCart } from "@/lib/hooks/use-cart";
import { SiteHeader } from "@/components/site-header";

export default function CartPage() {
  const { items, loading, updateQuantity, removeItem, total } = useCart();
  const [promoCode, setPromoCode] = useState("");
  const [promoResult, setPromoResult] = useState<
    { valid: boolean; reason?: string; pricing?: { discountAmount: number; total: number } } | null
  >(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  async function checkPromo() {
    if (!promoCode.trim() || !items.length) return;
    setCheckingPromo(true);
    const res = await fetch("/api/promo/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: promoCode,
        production_id: items[0]?.performance.production_id,
        lines: items.map((i) => ({ ticket_tier_id: i.ticket_tier_id, quantity: i.quantity })),
      }),
    });
    const data = await res.json();
    setPromoResult(data);
    setCheckingPromo(false);
  }

  return (
    <>
      <SiteHeader />
      <main className="flex-1 mx-auto max-w-3xl w-full px-6 py-12">
        <h1 className="font-display text-3xl mb-8">Your cart</h1>

        {loading && <p className="text-muted">Loading…</p>}

        {!loading && items.length === 0 && (
          <div className="ticket-stub rounded-lg p-8 text-center">
            <p className="text-muted mb-4">Your cart is empty.</p>
            <Link href="/" className="font-mono text-sm uppercase tracking-wide text-maroon underline">
              Browse productions
            </Link>
          </div>
        )}

        {items.length > 0 && (
          <div className="space-y-4">
            {items.map((item) => (
              <div
                key={item.id}
                className="ticket-stub rounded-lg px-6 py-4 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="font-display">{item.ticket_tier.label}</p>
                  <p className="text-xs text-muted font-mono">
                    {item.performance.label} · ₱{item.ticket_tier.price.toFixed(2)} each
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) => updateQuantity(item.id, Number(e.target.value))}
                    className="w-16 border border-ink/20 rounded px-2 py-1 font-mono text-sm"
                  />
                  <button
                    onClick={() => removeItem(item.id)}
                    className="text-xs font-mono uppercase text-maroon/70 hover:text-maroon"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}

            <div className="pt-6 border-t border-ink/10 space-y-4">
              <div className="flex gap-2">
                <input
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="Promo code"
                  className="flex-1 border border-ink/20 rounded px-3 py-2 font-mono text-sm uppercase"
                />
                <button
                  onClick={checkPromo}
                  disabled={checkingPromo}
                  className="px-4 py-2 rounded bg-ink/5 text-sm font-mono uppercase hover:bg-ink/10"
                >
                  Apply
                </button>
              </div>
              {promoResult && !promoResult.valid && (
                <p className="text-sm text-maroon">{promoResult.reason}</p>
              )}
              {promoResult?.valid && promoResult.pricing && (
                <p className="text-sm text-green-700">
                  Code applied — you save ₱{promoResult.pricing.discountAmount.toFixed(2)}
                </p>
              )}

              <div className="flex items-center justify-between font-display text-xl">
                <span>Total</span>
                <span>
                  ₱{(promoResult?.valid ? promoResult.pricing?.total ?? total : total).toFixed(2)}
                </span>
              </div>

              <Link
                href={`/checkout?promo=${encodeURIComponent(promoResult?.valid ? promoCode : "")}`}
                className="block w-full text-center py-3 rounded-md bg-curtain text-paper font-mono uppercase tracking-widest hover:bg-maroon-deep transition-colors"
              >
                Proceed to checkout
              </Link>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
