import { NextRequest, NextResponse } from "next/server";
import { getOrCreateCart } from "@/lib/cart-session";
import { createServiceClient } from "@/lib/supabase/service";
import { calculatePricing } from "@/lib/pricing";
import { sendBookingReceivedEmail } from "@/lib/email/send";
import type { TicketTier } from "@/types/database";

const HOLD_HOURS = 24;

export async function POST(req: NextRequest) {
  const formData = await req.formData();

  const buyer_name = formData.get("buyer_name") as string;
  const buyer_email = formData.get("buyer_email") as string;
  const buyer_phone = formData.get("buyer_phone") as string;
  const promo_code = (formData.get("promo_code") as string) || null;
  const proofFile = formData.get("payment_proof") as File | null;

  if (!buyer_name || !buyer_email) {
    return NextResponse.json({ error: "Name and email are required." }, { status: 400 });
  }
  if (!proofFile) {
    return NextResponse.json({ error: "Payment proof is required at checkout." }, { status: 400 });
  }

  const cart = await getOrCreateCart();
  const db = createServiceClient();

  const { data: items, error: itemsError } = await db
    .from("cart_items")
    .select("*, ticket_tier:ticket_tiers(*), performance:performances(*)")
    .eq("cart_id", cart.id);

  if (itemsError || !items?.length) {
    return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
  }

  // All items in a single checkout must belong to the same performance/production
  // in this MVP — keeps reservation modeling simple (one performance per order).
  const performanceIds = new Set(items.map((i) => i.performance_id));
  if (performanceIds.size > 1) {
    return NextResponse.json(
      { error: "Please check out one performance at a time." },
      { status: 400 }
    );
  }

  const performance = items[0].performance;
  const { data: production } = await db
    .from("productions")
    .select("*")
    .eq("id", performance.production_id)
    .single();

  if (!production) {
    return NextResponse.json({ error: "Production not found." }, { status: 404 });
  }

  // Re-check availability server-side right before committing (belt-and-suspenders
  // on top of the check in POST /api/cart, since time has passed).
  for (const item of items) {
    const tier: TicketTier = item.ticket_tier;
    const remaining = tier.quantity_available - tier.quantity_held;
    if (item.quantity > remaining) {
      return NextResponse.json(
        { error: `"${tier.label}" only has ${remaining} left. Please update your cart.` },
        { status: 409 }
      );
    }
  }

  // Resolve promo code (server-side validation, not trusting client-calculated totals)
  let promo = null;
  if (promo_code) {
    const { data } = await db
      .from("promo_codes")
      .select("*")
      .eq("code", promo_code.toUpperCase().trim())
      .maybeSingle();
    promo = data;
  }

  const cartLines = items.map((i) => ({ ticket_tier: i.ticket_tier as TicketTier, quantity: i.quantity }));
  const pricing = calculatePricing(cartLines, promo, production.id);

  // Upload payment proof to Storage
  const proofBytes = new Uint8Array(await proofFile.arrayBuffer());
  const proofPath = `payment-proofs/${cart.id}-${Date.now()}-${proofFile.name}`;
  const { error: uploadError } = await db.storage
    .from("payment-proofs")
    .upload(proofPath, proofBytes, { contentType: proofFile.type });

  if (uploadError) {
    return NextResponse.json({ error: `Proof upload failed: ${uploadError.message}` }, { status: 500 });
  }

  const { data: proofUrlData } = db.storage.from("payment-proofs").getPublicUrl(proofPath);

  // Generate a unique reference code (retry on the rare collision)
  let referenceCode = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: codeData } = await db.rpc("generate_reference_code");
    const candidate = codeData as unknown as string;
    const { data: clash } = await db
      .from("reservations")
      .select("id")
      .eq("reference_code", candidate)
      .maybeSingle();
    if (!clash) {
      referenceCode = candidate;
      break;
    }
  }
  if (!referenceCode) {
    return NextResponse.json({ error: "Could not generate a reference code, try again." }, { status: 500 });
  }

  const holdExpiresAt = new Date(Date.now() + HOLD_HOURS * 60 * 60 * 1000).toISOString();

  const { data: reservation, error: reservationError } = await db
    .from("reservations")
    .insert({
      production_id: production.id,
      performance_id: performance.id,
      reference_code: referenceCode,
      buyer_name,
      buyer_email,
      buyer_phone,
      promo_code_id: promo?.id ?? null,
      subtotal: pricing.subtotal,
      discount_amount: pricing.discountAmount,
      total: pricing.total,
      payment_status: "pending_review",
      booking_source: "public",
      payment_proof_url: proofUrlData.publicUrl,
      hold_expires_at: holdExpiresAt,
    })
    .select()
    .single();

  if (reservationError || !reservation) {
    return NextResponse.json(
      { error: `Failed to create reservation: ${reservationError?.message}` },
      { status: 500 }
    );
  }

  // Reservation items
  const reservationItemsPayload = items.map((i) => ({
    reservation_id: reservation.id,
    ticket_tier_id: i.ticket_tier_id,
    quantity: i.quantity,
    unit_price: i.ticket_tier.price,
  }));
  const { data: reservationItems, error: itemsInsertError } = await db
    .from("reservation_items")
    .insert(reservationItemsPayload)
    .select("*, ticket_tier:ticket_tiers(*)");

  if (itemsInsertError) {
    return NextResponse.json({ error: itemsInsertError.message }, { status: 500 });
  }

  // Hold inventory: bump quantity_held on each tier
  for (const item of items) {
    await db
      .from("ticket_tiers")
      .update({ quantity_held: item.ticket_tier.quantity_held + item.quantity })
      .eq("id", item.ticket_tier_id);
  }

  // Bump promo usage count
  if (promo && pricing.discountAmount > 0) {
    await db.from("promo_codes").update({ times_used: promo.times_used + 1 }).eq("id", promo.id);
  }

  // Convert cart, clear items
  await db.from("carts").update({ status: "converted" }).eq("id", cart.id);

  // Email 1 — pending confirmation, no QR yet
  await sendBookingReceivedEmail({
    reservation,
    production,
    performance,
    items: reservationItems,
  });
  await db
    .from("reservations")
    .update({ booking_email_sent_at: new Date().toISOString() })
    .eq("id", reservation.id);

  return NextResponse.json({ reservation });
}
