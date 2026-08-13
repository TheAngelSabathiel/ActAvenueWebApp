import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { sendHoldReminderEmail } from "@/lib/email/send";

/**
 * Call this on a schedule (e.g. every 30 min) via Vercel Cron or Supabase's
 * pg_cron -> Edge Function -> this route. Protect it with CRON_SECRET so it
 * can't be triggered by randoms hitting the URL.
 *
 * vercel.json:
 * { "crons": [{ "path": "/api/cron/hold-expiry", "schedule": "*\/30 * * * *" }] }
 */
export async function POST(req: NextRequest) {
  const secret = req.headers.get("authorization");
  if (secret !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = createServiceClient();
  const now = new Date();
  const remindAt = new Date(now.getTime() + 12 * 60 * 60 * 1000); // reminder ~12h before expiry

  // --- Reminders: pending_review, hold expires within the next 12h, not yet reminded ---
  const { data: dueForReminder } = await db
    .from("reservations")
    .select("*, production:productions(*), performance:performances(*)")
    .eq("payment_status", "pending_review")
    .is("reminder_email_sent_at", null)
    .lte("hold_expires_at", remindAt.toISOString())
    .gt("hold_expires_at", now.toISOString());

  for (const reservation of dueForReminder ?? []) {
    const { data: items } = await db
      .from("reservation_items")
      .select("*, ticket_tier:ticket_tiers(*)")
      .eq("reservation_id", reservation.id);

    await sendHoldReminderEmail({
      reservation,
      production: reservation.production,
      performance: reservation.performance,
      items: items ?? [],
    });
    await db
      .from("reservations")
      .update({ reminder_email_sent_at: now.toISOString() })
      .eq("id", reservation.id);
  }

  // --- Expiry: pending_review, hold_expires_at has passed -> release inventory ---
  const { data: expired } = await db
    .from("reservations")
    .select("*, reservation_items(*, ticket_tier:ticket_tiers(*))")
    .eq("payment_status", "pending_review")
    .lte("hold_expires_at", now.toISOString());

  for (const reservation of expired ?? []) {
    for (const item of reservation.reservation_items) {
      await db
        .from("ticket_tiers")
        .update({
          quantity_held: Math.max(0, item.ticket_tier.quantity_held - item.quantity),
        })
        .eq("id", item.ticket_tier_id);
    }
    // Record stays forever (no hard delete) and remains reopenable by admin.
    await db.from("reservations").update({ payment_status: "expired" }).eq("id", reservation.id);
  }

  return NextResponse.json({
    reminded: dueForReminder?.length ?? 0,
    expired: expired?.length ?? 0,
  });
}
