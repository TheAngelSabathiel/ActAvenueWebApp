"use client";

import { useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { SiteHeader } from "@/components/site-header";

export default function ReuploadPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const res = await fetch(`/api/reservation/${params.code}/reupload`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "Something went wrong.");
      setSubmitting(false);
      return;
    }

    router.push(`/reservation/${params.code}`);
  }

  return (
    <>
      <SiteHeader />
      <main className="flex-1 mx-auto max-w-xl w-full px-6 py-12">
        <div className="ticket-stub rounded-lg p-8 space-y-6">
          <h1 className="font-display text-2xl">Re-upload payment proof</h1>
          <p className="text-sm text-ink/70">
            Reference code <span className="font-mono">{params.code}</span>. Upload a clearer
            copy of your payment proof — this reopens your booking for review.
          </p>
          <form onSubmit={handleSubmit} className="space-y-4" encType="multipart/form-data">
            <input type="file" name="payment_proof" accept="image/*,application/pdf" required className="w-full text-sm" />
            {error && <p className="text-sm text-maroon">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-md bg-curtain text-paper font-mono uppercase tracking-widest hover:bg-maroon-deep transition-colors disabled:opacity-50"
            >
              {submitting ? "Uploading…" : "Submit for review"}
            </button>
          </form>
        </div>
      </main>
    </>
  );
}
