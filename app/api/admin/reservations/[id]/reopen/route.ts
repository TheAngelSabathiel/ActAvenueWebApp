import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { requireStaff } from "@/lib/admin-auth";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireStaff();
  if (authError) return authError;

  const { id } = await params;
  const db = createServiceClient();

  const { data: reservation } = await db.from("reservations").select("*").eq("id", id).single();

  if (!reservation) {
    return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
  }

  if (!["rejected", "expired"].includes(reservation.payment_status)) {
    return NextResponse.json(
      { error: "Only rejected or expired reservations can be reopened." },
      { status: 400 }
    );
  }

  // If it was expired, its inventory hold was already released — reopening
  // needs to re-check and re-apply the hold, since someone else may have
  // since booked those seats.
  if (reservation.payment_status === "expired") {
    const { data: items } = await db
      .from("reservation_items")
      .select("*, ticket_tier:ticket_tiers(*)")
      .eq("reservation_id", id);

    for (const item of items ?? []) {
      const remaining = item.ticket_tier.quantity_available - item.ticket_tier.quantity_held;
      if (item.quantity > remaining) {
        return NextResponse.json(
          {
            error: `Can't reopen — "${item.ticket_tier.label}" no longer has enough availability (${remaining} left).`,
          },
          { status: 409 }
        );
      }
    }

    for (const item of items ?? []) {
      await db
        .from("ticket_tiers")
        .update({ quantity_held: item.ticket_tier.quantity_held + item.quantity })
        .eq("id", item.ticket_tier_id);
    }
  }

  const { data: updated, error } = await db
    .from("reservations")
    .update({
      payment_status: "pending_review",
      reopened_at: new Date().toISOString(),
      hold_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    })
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reservation: updated });
}
