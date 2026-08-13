import Image from "next/image";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/service";
import { SiteHeader } from "@/components/site-header";

async function getReservation(code: string) {
  const db = createServiceClient();
  const { data } = await db
    .from("reservations")
    .select("*, production:productions(*), performance:performances(*), reservation_items(*, ticket_tier:ticket_tiers(*))")
    .eq("reference_code", code.toUpperCase())
    .maybeSingle();
  return data;
}

const STATUS_COPY: Record<string, { label: string; tone: string; body: string }> = {
  pending_review: {
    label: "Pending confirmation",
    tone: "bg-gold/20 text-maroon",
    body: "We're verifying your payment. You'll get a second email with your e-ticket QR code once it's approved — usually within a day.",
  },
  confirmed: {
    label: "Confirmed",
    tone: "bg-green-100 text-green-800",
    body: "You're all set. Show the QR code below at the door.",
  },
  rejected: {
    label: "Payment not verified",
    tone: "bg-red-100 text-red-800",
    body: "We couldn't verify your payment proof. Please re-upload a clearer copy using the link we emailed you.",
  },
  expired: {
    label: "Hold expired",
    tone: "bg-ink/10 text-ink/60",
    body: "This hold expired before payment was confirmed. Contact us if you'd still like these tickets.",
  },
};

export default async function ReservationStatusPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const reservation = await getReservation(code);

  if (!reservation) notFound();

  const status = STATUS_COPY[reservation.payment_status];

  return (
    <>
      <SiteHeader />
      <main className="flex-1 mx-auto max-w-xl w-full px-6 py-12">
        <div className="ticket-stub rounded-lg p-8 space-y-6">
          <div>
            <span className={`inline-block px-3 py-1 rounded-full text-xs font-mono uppercase tracking-wide ${status.tone}`}>
              {status.label}
            </span>
            <h1 className="font-display text-2xl mt-4">{reservation.production.title}</h1>
            <p className="text-sm text-muted font-mono mt-1">
              Reference code: {reservation.reference_code}
            </p>
          </div>

          <p className="text-sm text-ink/80">{status.body}</p>

          {reservation.payment_status === "confirmed" && reservation.qr_code_url && (
            <div className="flex justify-center py-4">
              <Image
                src={reservation.qr_code_url}
                alt="E-ticket QR code"
                width={220}
                height={220}
                className="rounded-md border border-ink/10"
              />
            </div>
          )}

          <div className="border-t border-ink/10 pt-4 space-y-1 text-sm">
            {reservation.reservation_items.map((item: { id: string; quantity: number; ticket_tier: { label: string } }) => (
              <div key={item.id} className="flex justify-between">
                <span>
                  {item.quantity} × {item.ticket_tier.label}
                </span>
              </div>
            ))}
            <div className="flex justify-between font-display text-lg pt-2">
              <span>Total</span>
              <span>₱{reservation.total.toFixed(2)}</span>
            </div>
          </div>

          {reservation.payment_status === "rejected" && (
            <a
              href={`/reservation/${reservation.reference_code}/reupload`}
              className="block w-full text-center py-3 rounded-md bg-curtain text-paper font-mono uppercase tracking-widest hover:bg-maroon-deep transition-colors"
            >
              Re-upload payment proof
            </a>
          )}
        </div>
      </main>
    </>
  );
}
