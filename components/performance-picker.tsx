"use client";

import { useState } from "react";
import { useCart } from "@/lib/hooks/use-cart";
import type { PerformanceWithTiers } from "@/types/database";

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("en-PH", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function PerformancePicker({ performances }: { performances: PerformanceWithTiers[] }) {
  const { addItem } = useCart();
  const [activeId, setActiveId] = useState(performances[0]?.id);
  const [status, setStatus] = useState<Record<string, "idle" | "adding" | "added" | "error">>({});

  const active = performances.find((p) => p.id === activeId);

  async function handleAdd(tierId: string, performanceId: string) {
    setStatus((s) => ({ ...s, [tierId]: "adding" }));
    try {
      await addItem(tierId, performanceId, 1);
      setStatus((s) => ({ ...s, [tierId]: "added" }));
      setTimeout(() => setStatus((s) => ({ ...s, [tierId]: "idle" })), 1500);
    } catch {
      setStatus((s) => ({ ...s, [tierId]: "error" }));
    }
  }

  if (!performances.length) {
    return <p className="text-muted italic">No performances scheduled yet — check back soon.</p>;
  }

  return (
    <div className="space-y-6">
      {/* Performance date tabs */}
      <div className="flex flex-wrap gap-2">
        {performances.map((p) => (
          <button
            key={p.id}
            onClick={() => setActiveId(p.id)}
            className={`px-4 py-2 text-sm font-mono uppercase tracking-wide rounded-full border transition-colors ${
              activeId === p.id
                ? "bg-maroon text-paper border-maroon"
                : "border-ink/20 text-ink/70 hover:border-maroon"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {active && (
        <div className="space-y-4">
          <div className="text-sm text-muted">
            {formatDate(active.datetime)} · {active.venue}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {active.ticket_tiers.map((tier) => {
              const s = status[tier.id] ?? "idle";
              const soldOut = tier.remaining <= 0;
              return (
                <div
                  key={tier.id}
                  className="ticket-stub rounded-lg px-6 py-5 flex flex-col gap-3 shadow-sm"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-display text-lg">{tier.label}</p>
                      {tier.discount_active && (
                        <span className="inline-block mt-1 text-xs font-mono uppercase tracking-wide text-maroon bg-gold/20 px-2 py-0.5 rounded">
                          Limited-time price
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-lg text-maroon">₱{tier.price.toFixed(2)}</p>
                  </div>

                  <p className="text-xs text-muted font-mono">
                    {soldOut ? "Sold out" : `${tier.remaining} left`}
                  </p>

                  <button
                    disabled={soldOut || s === "adding"}
                    onClick={() => handleAdd(tier.id, active.id)}
                    className="mt-auto w-full py-2 rounded-md bg-curtain text-paper text-sm font-mono uppercase tracking-widest hover:bg-maroon-deep transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {soldOut ? "Sold out" : s === "added" ? "Added ✓" : s === "adding" ? "Adding…" : "Add to cart"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
