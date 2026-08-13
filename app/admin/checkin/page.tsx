"use client";

import { useState } from "react";

type Result = {
  id: string;
  reference_code: string;
  buyer_name: string;
  payment_status: string;
  checked_in: boolean;
  checked_in_at: string | null;
  reservation_items: { id: string; quantity: number; ticket_tier: { label: string } }[];
};

export default function CheckinPage() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function search() {
    if (!q.trim()) return;
    setLoading(true);
    setMessage(null);
    const res = await fetch(`/api/checkin?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    setResults(data.results ?? []);
    setLoading(false);
  }

  async function checkIn(id: string) {
    const res = await fetch("/api/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reservation_id: id }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error);
      return;
    }
    setMessage(`Checked in ${data.reservation.buyer_name}.`);
    search();
  }

  return (
    <div className="max-w-xl">
      <h1 className="font-display text-3xl mb-6">Door check-in</h1>
      <div className="flex gap-2 mb-4">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && search()}
          placeholder="Reference code or name"
          className="flex-1 border border-ink/20 rounded px-3 py-2 font-mono"
        />
        <button
          onClick={search}
          disabled={loading}
          className="px-4 py-2 rounded bg-curtain text-paper text-sm font-mono uppercase"
        >
          Search
        </button>
      </div>

      {message && <p className="text-sm mb-4 text-maroon">{message}</p>}

      <div className="space-y-3">
        {results.map((r) => (
          <div key={r.id} className="ticket-stub rounded-lg p-4 flex items-center justify-between">
            <div>
              <p className="font-display">{r.buyer_name}</p>
              <p className="text-xs font-mono text-muted">
                {r.reference_code} · {r.reservation_items.map((i) => `${i.quantity}× ${i.ticket_tier.label}`).join(", ")}
              </p>
              <p className="text-xs text-muted">Status: {r.payment_status}</p>
            </div>
            {r.checked_in ? (
              <span className="text-xs font-mono uppercase text-green-700">
                Checked in {r.checked_in_at ? new Date(r.checked_in_at).toLocaleTimeString() : ""}
              </span>
            ) : (
              <button
                onClick={() => checkIn(r.id)}
                disabled={r.payment_status !== "confirmed"}
                className="px-3 py-1.5 rounded bg-green-700 text-white text-xs font-mono uppercase disabled:opacity-40"
              >
                Check in
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
