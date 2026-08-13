import { Resend } from "resend";
import type { Performance, Production, Reservation, ReservationItem, TicketTier } from "@/types/database";

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM = process.env.EMAIL_FROM ?? "tickets@yourtheater.example";

type ReservationEmailContext = {
  reservation: Reservation;
  production: Production;
  performance: Performance;
  items: (ReservationItem & { ticket_tier: TicketTier })[];
};

function money(n: number) {
  return `PHP ${n.toFixed(2)}`;
}

function itemsList(items: ReservationEmailContext["items"]) {
  return items
    .map((i) => `  - ${i.quantity} x ${i.ticket_tier.label} @ ${money(i.unit_price)}`)
    .join("\n");
}

function showDetails(production: Production, performance: Performance) {
  const when = new Date(performance.datetime).toLocaleString("en-PH", {
    dateStyle: "full",
    timeStyle: "short",
  });
  return `${production.title}\n${performance.label} — ${when}\n${performance.venue}`;
}

/** Email 1 — sent immediately on booking. No QR yet, status is pending review. */
export async function sendBookingReceivedEmail(ctx: ReservationEmailContext) {
  const { reservation, production, performance, items } = ctx;
  if (!reservation.buyer_email) return null; // admin_manual walk-ins may have no email

  return resend.emails.send({
    from: FROM,
    to: reservation.buyer_email,
    subject: `Booking received — ${production.title} (pending confirmation)`,
    text: `Hi ${reservation.buyer_name},

We've received your booking. It's currently pending confirmation while we verify your payment — you'll get a second email with your e-ticket and QR code once it's approved.

Reference code: ${reservation.reference_code}

${showDetails(production, performance)}

${itemsList(items)}

Total: ${money(reservation.total)}

If we don't receive/verify payment within 24 hours, this hold is released automatically.

— ${production.title} team`,
  });
}

/** Email 2 — sent when admin approves. Includes QR/e-ticket + full show details. */
export async function sendApprovedEmail(
  ctx: ReservationEmailContext,
  qrCodeUrl: string
) {
  const { reservation, production, performance, items } = ctx;
  if (!reservation.buyer_email) return null;

  return resend.emails.send({
    from: FROM,
    to: reservation.buyer_email,
    subject: `You're confirmed — ${production.title}`,
    html: `<p>Hi ${reservation.buyer_name},</p>
<p>Your booking is confirmed. Show this QR code at the door.</p>
<p><img src="${qrCodeUrl}" alt="QR code" width="240" height="240" /></p>
<p><strong>Reference code:</strong> ${reservation.reference_code}</p>
<pre>${showDetails(production, performance)}

${itemsList(items)}

Total: ${money(reservation.total)}</pre>
<p>See you at the show!</p>`,
    text: `Hi ${reservation.buyer_name},

Your booking is confirmed! Reference code: ${reservation.reference_code}

${showDetails(production, performance)}

${itemsList(items)}

Total: ${money(reservation.total)}

Your QR e-ticket is attached/embedded in this email — show it at the door.`,
  });
}

/** Email 3 — sent when admin rejects. Asks buyer to re-submit payment proof. */
export async function sendRejectedEmail(ctx: ReservationEmailContext, reuploadUrl: string) {
  const { reservation, production } = ctx;
  if (!reservation.buyer_email) return null;

  return resend.emails.send({
    from: FROM,
    to: reservation.buyer_email,
    subject: `Action needed — payment proof for ${production.title}`,
    text: `Hi ${reservation.buyer_name},

We weren't able to verify the payment proof for your booking (reference code ${reservation.reference_code}).${
      reservation.rejection_reason ? `\n\nReason: ${reservation.rejection_reason}` : ""
    }

Please re-upload a clear payment proof here:
${reuploadUrl}

Your reserved slot is held while you do this, but may be released if we don't hear back — please act soon.

— ${production.title} team`,
  });
}

/** Reminder — sent ~12h before the 24h hold expires, if still pending_review. */
export async function sendHoldReminderEmail(ctx: ReservationEmailContext) {
  const { reservation, production } = ctx;
  if (!reservation.buyer_email) return null;

  return resend.emails.send({
    from: FROM,
    to: reservation.buyer_email,
    subject: `Reminder — your ${production.title} booking is still pending`,
    text: `Hi ${reservation.buyer_name},

Just a reminder that your booking (reference code ${reservation.reference_code}) is still pending payment confirmation. Your held tickets will be released if we don't verify payment soon.

— ${production.title} team`,
  });
}
