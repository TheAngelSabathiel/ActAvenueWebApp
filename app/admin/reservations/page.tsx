"use client";

import { useCallback, useEffect, useState } from "react";

type Row = {
  id: string;
  reference_code: string;
  buyer_name: string;
  buyer_email: string | null;
  payment_status: "pending_review" | "confirmed" | "rejected" | "expired";
  booking_source: string;
  total: number;
  payment_proof_url: string | null;
  production: { title: string };
  performance: { label: string; datetime: string };
  reservation_items: { id: string; quantity: number; ticket_tier: { label: string } }[];
};

const STATUS_TABS = ["all", "pending_review", "confirmed", "rejected", "expired"] as const;

const STATUS_STYLE: Record<string, string> = {
  pending_review: "bg-gold/20 text-maroon",
  confirmed: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-800",
  expired: "bg-ink/10 text-ink/60",
};

export default function AdminReservationsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [tab, setTab] = useState<(typeof STATUS_TABS)[number]>("pending_review");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/admin/reservations?status=${tab}`);
    const data = await res.json();
    setRows(data.reservations ?? []);
    setLoading(false);
  }, [tab]);

  useEffect(() => {
    // Refetch on mount and whenever the status tab changes — intentional.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function act(id: string, action: "approve" | "reject" | "reopen" | "resend-email") {
    setBusyId(id);
    const reason =
      action === "reject" ? window.prompt("Rejection reason (optional):") ?? undefined : undefined;
    const res = await fetch(`/api/admin/reservations/${id}/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: action === "reject" ? JSON.stringify({ reason }) : undefined,
    });
    const data = await res.json();
    setBusyId(null);
    if (!res.ok) {
      alert(data.error ?? "Action failed");
      return;
    }
    load();
  }

  return (
    <div>
      <h1 className="font-display text-3xl mb-6">Reservations</h1>

      <div className="flex gap-2 mb-6">
        {STATUS_TABS.map((s) => (
          <button
            key={s}
            onClick={() => setTab(s)}
            className={`px-3 py-1.5 rounded-full text-xs font-mono uppercase tracking-wide border ${
              tab === s ? "bg-maroon text-paper border-maroon" : "border-ink/20 text-ink/60"
            }`}
          >
            {s.replace("_", " ")}
          </button>
        ))}
      </div>

      {loading && <p className="text-muted">Loading…</p>}

      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.id} className="ticket-stub rounded-lg p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span
                  className={`inline-block px-2 py-0.5 rounded-full text-xs font-mono uppercase mb-2 ${STATUS_STYLE[r.payment_status]}`}
                >
                  {r.payment_status.replace("_", " ")}
                </span>
                <p className="font-display text-lg">{r.buyer_name}</p>
                <p className="text-xs text-muted font-mono">
                  {r.reference_code} · {r.buyer_email ?? "no email (walk-in)"} · {r.booking_source}
                </p>
                <p className="text-sm mt-1">
                  {r.production.title} — {r.performance.label}
                </p>
                <p className="text-xs text-muted">
                  {r.reservation_items.map((i) => `${i.quantity}× ${i.ticket_tier.label}`).join(", ")}
                  {" · "}
                  <span className="font-mono">₱{r.total.toFixed(2)}</span>
                </p>
              </div>

              <div className="flex flex-col items-end gap-2">
                {r.payment_proof_url && (
                  <a
                    href={r.payment_proof_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-mono uppercase text-maroon underline"
                  >
                    View proof
                  </a>
                )}
                <div className="flex gap-2">
                  {r.payment_status === "pending_review" && (
                    <>
                      <button
                        disabled={busyId === r.id}
                        onClick={() => act(r.id, "approve")}
                        className="px-3 py-1.5 rounded bg-green-700 text-white text-xs font-mono uppercase disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        disabled={busyId === r.id}
                        onClick={() => act(r.id, "reject")}
                        className="px-3 py-1.5 rounded bg-maroon text-white text-xs font-mono uppercase disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {["rejected", "expired"].includes(r.payment_status) && (
                    <button
                      disabled={busyId === r.id}
                      onClick={() => act(r.id, "reopen")}
                      className="px-3 py-1.5 rounded bg-ink/10 text-xs font-mono uppercase disabled:opacity-50"
                    >
                      Reopen
                    </button>
                  )}
                  <button
                    disabled={busyId === r.id}
                    onClick={() => act(r.id, "resend-email")}
                    className="px-3 py-1.5 rounded border border-ink/20 text-xs font-mono uppercase disabled:opacity-50"
                  >
                    Resend email
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}

        {!loading && rows.length === 0 && (
          <p className="text-muted text-sm">No reservations in this view.</p>
        )}
      </div>
    </div>
  );
}
