import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { requireStaff } from "@/lib/admin-auth";

// GET /api/checkin?q=<reference code or name>&performance_id=<id>
export async function GET(req: NextRequest) {
  const authError = await requireStaff();
  if (authError) return authError;

  const q = req.nextUrl.searchParams.get("q")?.trim();
  const performanceId = req.nextUrl.searchParams.get("performance_id");
  if (!q) return NextResponse.json({ error: "Missing query" }, { status: 400 });

  const db = createServiceClient();
  let query = db
    .from("reservations")
    .select("*, reservation_items(*, ticket_tier:ticket_tiers(*))")
    .or(`reference_code.eq.${q.toUpperCase()},buyer_name.ilike.%${q}%`);

  if (performanceId) query = query.eq("performance_id", performanceId);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ results: data });
}

// POST /api/checkin  { reservation_id }
export async function POST(req: NextRequest) {
  const authError = await requireStaff();
  if (authError) return authError;

  const { reservation_id } = await req.json();
  const db = createServiceClient();

  const { data: reservation } = await db
    .from("reservations")
    .select("*")
    .eq("id", reservation_id)
    .single();

  if (!reservation) {
    return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
  }
  if (reservation.payment_status !== "confirmed") {
    return NextResponse.json(
      { error: `Cannot check in — payment status is "${reservation.payment_status}", not confirmed.` },
      { status: 409 }
    );
  }
  if (reservation.checked_in) {
    return NextResponse.json(
      { error: `Already checked in at ${reservation.checked_in_at}.` },
      { status: 409 }
    );
  }

  const { data: updated, error } = await db
    .from("reservations")
    .update({ checked_in: true, checked_in_at: new Date().toISOString() })
    .eq("id", reservation_id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reservation: updated });
}
