import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { requireStaff } from "@/lib/admin-auth";
import { generateQrPngBuffer } from "@/lib/qr";
import { sendApprovedEmail, sendBookingReceivedEmail } from "@/lib/email/send";

export async function POST(req: NextRequest) {
  const authError = await requireStaff();
  if (authError) return authError;

  const {
    performance_id,
    buyer_name,
    buyer_email, // optional — walk-ins may have none
    buyer_phone,
    status, // "confirmed" | "pending_review" — admin decides
    items, // [{ ticket_tier_id, quantity }]
  } = await req.json();

  if (!performance_id || !buyer_name || !items?.length || !status) {
    return NextResponse.json({ error: "Missing required fields." }, { status: 400 });
  }
  if (!["confirmed", "pending_review"].includes(status)) {
    return NextResponse.json({ error: "status must be confirmed or pending_review" }, { status: 400 });
  }

  const db = createServiceClient();

  const { data: performance } = await db
    .from("performances")
    .select("*")
    .eq("id", performance_id)
    .single();
  if (!performance) return NextResponse.json({ error: "Performance not found" }, { status: 404 });

  const { data: production } = await db
    .from("productions")
    .select("*")
    .eq("id", performance.production_id)
    .single();
  if (!production) return NextResponse.json({ error: "Production not found" }, { status: 404 });

  const tierIds = items.map((i: { ticket_tier_id: string }) => i.ticket_tier_id);
  const { data: tiers } = await db.from("ticket_tiers").select("*").in("id", tierIds);
  const tierMap = new Map((tiers ?? []).map((t) => [t.id, t]));

  let subtotal = 0;
  for (const item of items) {
    const tier = tierMap.get(item.ticket_tier_id);
    if (!tier) return NextResponse.json({ error: "Ticket tier not found" }, { status: 404 });
    const remaining = tier.quantity_available - tier.quantity_held;
    if (item.quantity > remaining) {
      return NextResponse.json(
        { error: `"${tier.label}" only has ${remaining} left.` },
        { status: 409 }
      );
    }
    subtotal += tier.price * item.quantity;
  }

  const { data: codeData } = await db.rpc("generate_reference_code");
  const referenceCode = codeData as unknown as string;

  const { data: reservation, error: reservationError } = await db
    .from("reservations")
    .insert({
      production_id: production.id,
      performance_id: performance.id,
      reference_code: referenceCode,
      buyer_name,
      buyer_email: buyer_email || null,
      buyer_phone: buyer_phone || null,
      subtotal,
      discount_amount: 0,
      total: subtotal,
      payment_status: status,
      booking_source: "admin_manual",
      hold_expires_at: status === "pending_review"
        ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        : null,
    })
    .select()
    .single();

  if (reservationError || !reservation) {
    return NextResponse.json({ error: reservationError?.message }, { status: 500 });
  }

  const reservationItemsPayload = items.map((i: { ticket_tier_id: string; quantity: number }) => ({
    reservation_id: reservation.id,
    ticket_tier_id: i.ticket_tier_id,
    quantity: i.quantity,
    unit_price: tierMap.get(i.ticket_tier_id)!.price,
  }));
  const { data: reservationItems } = await db
    .from("reservation_items")
    .insert(reservationItemsPayload)
    .select("*, ticket_tier:ticket_tiers(*)");

  // Hold inventory regardless of status — a confirmed walk-in still occupies a seat.
  for (const item of items) {
    const tier = tierMap.get(item.ticket_tier_id);
    await db
      .from("ticket_tiers")
      .update({ quantity_held: tier.quantity_held + item.quantity })
      .eq("id", item.ticket_tier_id);
  }

  const ctx = {
    reservation,
    production,
    performance,
    items: reservationItems ?? [],
  };

  if (status === "confirmed") {
    // Generate QR immediately, same as the approval step.
    const qrBuffer = await generateQrPngBuffer(referenceCode);
    const qrPath = `qr-codes/${referenceCode}.png`;
    await db.storage.from("e-tickets").upload(qrPath, qrBuffer, {
      contentType: "image/png",
      upsert: true,
    });
    const { data: qrUrlData } = db.storage.from("e-tickets").getPublicUrl(qrPath);

    await db
      .from("reservations")
      .update({ qr_code_url: qrUrlData.publicUrl })
      .eq("id", reservation.id);

    if (buyer_email) {
      await sendApprovedEmail(ctx, qrUrlData.publicUrl);
      await db
        .from("reservations")
        .update({ approval_email_sent_at: new Date().toISOString() })
        .eq("id", reservation.id);
    }
    // No email + no QR delivered: door check-in falls back to reference-code/name lookup for this entry.
  } else if (buyer_email) {
    await sendBookingReceivedEmail(ctx);
    await db
      .from("reservations")
      .update({ booking_email_sent_at: new Date().toISOString() })
      .eq("id", reservation.id);
  }

  return NextResponse.json({ reservation });
}
