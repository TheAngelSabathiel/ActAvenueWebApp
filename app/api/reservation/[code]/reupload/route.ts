import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const formData = await req.formData();
  const proofFile = formData.get("payment_proof") as File | null;

  if (!proofFile) {
    return NextResponse.json({ error: "Payment proof is required." }, { status: 400 });
  }

  const db = createServiceClient();

  const { data: reservation } = await db
    .from("reservations")
    .select("*")
    .eq("reference_code", code.toUpperCase())
    .maybeSingle();

  if (!reservation) {
    return NextResponse.json({ error: "Reservation not found." }, { status: 404 });
  }
  if (reservation.payment_status !== "rejected") {
    return NextResponse.json(
      { error: "Only rejected reservations can re-upload proof here." },
      { status: 400 }
    );
  }

  const proofBytes = new Uint8Array(await proofFile.arrayBuffer());
  const proofPath = `payment-proofs/${reservation.id}-${Date.now()}-${proofFile.name}`;
  const { error: uploadError } = await db.storage
    .from("payment-proofs")
    .upload(proofPath, proofBytes, { contentType: proofFile.type });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  const { data: proofUrlData } = db.storage.from("payment-proofs").getPublicUrl(proofPath);

  // Buyer re-submitting proof reopens it for admin review — same state as
  // the admin-initiated "Reopen" action, just triggered from the buyer side.
  const { data: updated, error } = await db
    .from("reservations")
    .update({
      payment_proof_url: proofUrlData.publicUrl,
      payment_status: "pending_review",
      reopened_at: new Date().toISOString(),
      hold_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    })
    .eq("id", reservation.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reservation: updated });
}
