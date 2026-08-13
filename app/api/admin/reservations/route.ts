import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { requireStaff } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const authError = await requireStaff();
  if (authError) return authError;

  const status = req.nextUrl.searchParams.get("status"); // optional filter
  const db = createServiceClient();

  let query = db
    .from("reservations")
    .select("*, production:productions(title), performance:performances(label, datetime), reservation_items(*, ticket_tier:ticket_tiers(label))")
    .order("created_at", { ascending: false });

  if (status && status !== "all") {
    query = query.eq("payment_status", status);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ reservations: data });
}
