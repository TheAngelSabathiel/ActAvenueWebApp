import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { requireStaff } from "@/lib/admin-auth";
import { sendRejectedEmail } from "@/lib/email/send";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireStaff();
  if (authError) return authError;

  const { id } = await params;
  const { reason } = await req.json().catch(() => ({ reason: null }));

  const db = createServiceClient();

  const { data: reservation, error } = await db
    .from("reservations")
    .select("*, production:productions(*), performance:performances(*)")
    .eq("id", id)
    .single();

  if (error || !reservation) {
    return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
  }

  const { data: updated, error: updateError } = await db
    .from("reservations")
    .update({ payment_status: "rejected", rejection_reason: reason ?? null })
    .eq("id", id)
    .select()
    .single();

  if (updateError || !updated) {
    return NextResponse.json({ error: updateError?.message }, { status: 500 });
  }

  const { data: items } = await db
    .from("reservation_items")
    .select("*, ticket_tier:ticket_tiers(*)")
    .eq("reservation_id", id);

  const reuploadUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/reservation/${updated.reference_code}/reupload`;

  await sendRejectedEmail(
    {
      reservation: updated,
      production: reservation.production,
      performance: reservation.performance,
      items: items ?? [],
    },
    reuploadUrl
  );

  await db
    .from("reservations")
    .update({ rejection_email_sent_at: new Date().toISOString() })
    .eq("id", id);

  // NOTE: rejected reservations are NOT deleted and their inventory hold is
  // intentionally left in place until they either reopen->approve or the
  // 24h hold-expiry job releases it — see /api/admin/reservations/[id]/reopen
  // and the scheduled expiry job.

  return NextResponse.json({ reservation: updated });
}
