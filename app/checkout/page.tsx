"use client";

import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useCart } from "@/lib/hooks/use-cart";
import { SiteHeader } from "@/components/site-header";

export default function CheckoutPage() {
  const { items, total } = useCart();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const promo = searchParams.get("promo");
    if (promo) formData.set("promo_code", promo);

    const res = await fetch("/api/checkout", { method: "POST", body: formData });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "Something went wrong.");
      setSubmitting(false);
      return;
    }

    router.push(`/reservation/${data.reservation.reference_code}`);
  }

  return (
    <>
      <SiteHeader />
      <main className="flex-1 mx-auto max-w-2xl w-full px-6 py-12">
        <h1 className="font-display text-3xl mb-2">Checkout</h1>
        <p className="text-muted mb-8">
          Fill in your details and attach your payment proof — one step, no need to check email
          first.
        </p>

        <div className="ticket-stub rounded-lg p-6 mb-8">
          {items.map((item) => (
            <div key={item.id} className="flex justify-between text-sm py-1">
              <span>
                {item.quantity} × {item.ticket_tier.label}
              </span>
              <span className="font-mono">₱{(item.ticket_tier.price * item.quantity).toFixed(2)}</span>
            </div>
          ))}
          <div className="flex justify-between font-display text-lg pt-3 mt-3 border-t border-ink/10">
            <span>Total</span>
            <span>₱{total.toFixed(2)}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5" encType="multipart/form-data">
          <div>
            <label className="block text-sm font-mono uppercase tracking-wide mb-1">
              Full name
            </label>
            <input
              name="buyer_name"
              required
              className="w-full border border-ink/20 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-sm font-mono uppercase tracking-wide mb-1">Email</label>
            <input
              type="email"
              name="buyer_email"
              required
              className="w-full border border-ink/20 rounded px-3 py-2"
            />
            <p className="text-xs text-muted mt-1">
              Your confirmation and, later, your e-ticket QR code go here.
            </p>
          </div>
          <div>
            <label className="block text-sm font-mono uppercase tracking-wide mb-1">Phone</label>
            <input name="buyer_phone" className="w-full border border-ink/20 rounded px-3 py-2" />
          </div>
          <div>
            <label className="block text-sm font-mono uppercase tracking-wide mb-1">
              Payment proof
            </label>
            <input
              type="file"
              name="payment_proof"
              accept="image/*,application/pdf"
              required
              className="w-full text-sm"
            />
            <p className="text-xs text-muted mt-1">
              Screenshot of your GCash/bank transfer. We&apos;ll review this before confirming — you&apos;ll
              get an email either way.
            </p>
          </div>

          {error && <p className="text-sm text-maroon">{error}</p>}

          <button
            type="submit"
            disabled={submitting || items.length === 0}
            className="w-full py-3 rounded-md bg-curtain text-paper font-mono uppercase tracking-widest hover:bg-maroon-deep transition-colors disabled:opacity-50"
          >
            {submitting ? "Submitting…" : "Submit booking"}
          </button>
        </form>
      </main>
    </>
  );
}
