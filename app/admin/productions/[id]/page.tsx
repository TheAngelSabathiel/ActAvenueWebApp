"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";

type Production = {
  id: string;
  title: string;
  description: string | null;
  poster_url: string | null;
  banner_url: string | null;
  status: "draft" | "published" | "closed";
  slug: string;
};

type Tier = {
  id: string;
  label: string;
  price: number;
  quantity_available: number;
  quantity_held: number;
  is_discount_tier: boolean;
  discount_valid_from: string | null;
  discount_valid_until: string | null;
};

type Performance = {
  id: string;
  label: string;
  datetime: string;
  venue: string;
  capacity: number;
  ticket_tiers: Tier[];
};

export default function ProductionEditorPage() {
  const { id } = useParams<{ id: string }>();
  const [production, setProduction] = useState<Production | null>(null);
  const [performances, setPerformances] = useState<Performance[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [pRes, perfRes] = await Promise.all([
      fetch(`/api/admin/productions/${id}`),
      fetch(`/api/admin/productions/${id}/performances`),
    ]);
    setProduction((await pRes.json()).production);
    setPerformances((await perfRes.json()).performances ?? []);
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function saveField(field: keyof Production, value: string) {
    setSaving(true);
    const res = await fetch(`/api/admin/productions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: value }),
    });
    const data = await res.json();
    setSaving(false);
    if (res.ok) setProduction(data.production);
  }

  async function uploadMedia(kind: "poster" | "banner", file: File) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("kind", kind);
    setSaving(true);
    const res = await fetch(`/api/admin/productions/${id}/media`, { method: "POST", body: formData });
    const data = await res.json();
    setSaving(false);
    if (res.ok) setProduction(data.production);
  }

  async function addPerformance(formData: FormData) {
    const res = await fetch(`/api/admin/productions/${id}/performances`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: formData.get("label"),
        datetime: formData.get("datetime"),
        venue: formData.get("venue"),
        capacity: Number(formData.get("capacity")),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error);
      return;
    }
    load();
  }

  async function addTier(performanceId: string, formData: FormData) {
    const isDiscount = formData.get("is_discount_tier") === "on";
    const res = await fetch(`/api/admin/performances/${performanceId}/tiers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: formData.get("label"),
        price: Number(formData.get("price")),
        quantity_available: Number(formData.get("quantity_available")),
        is_discount_tier: isDiscount,
        discount_valid_from: isDiscount ? formData.get("discount_valid_from") || null : null,
        discount_valid_until: isDiscount ? formData.get("discount_valid_until") || null : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error);
      return;
    }
    load();
  }

  if (!production) return <p className="text-muted">Loading…</p>;

  return (
    <div className="max-w-3xl space-y-10">
      <div>
        <h1 className="font-display text-3xl mb-1">{production.title}</h1>
        <p className="text-xs font-mono text-muted">
          /{production.slug} {saving && "· saving…"}
        </p>
      </div>

      {/* ---- Banner / poster / description / status ---- */}
      <section className="ticket-stub rounded-lg p-6 space-y-5">
        <h2 className="font-display text-xl">Landing page content</h2>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-mono uppercase text-muted mb-1">Banner</label>
            {production.banner_url && (
              <Image
                src={production.banner_url}
                alt="Banner"
                width={300}
                height={150}
                className="rounded mb-2 object-cover w-full h-32"
              />
            )}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => e.target.files?.[0] && uploadMedia("banner", e.target.files[0])}
              className="text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-mono uppercase text-muted mb-1">Poster</label>
            {production.poster_url && (
              <Image
                src={production.poster_url}
                alt="Poster"
                width={120}
                height={180}
                className="rounded mb-2 object-cover"
              />
            )}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => e.target.files?.[0] && uploadMedia("poster", e.target.files[0])}
              className="text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-mono uppercase text-muted mb-1">Description</label>
          <textarea
            defaultValue={production.description ?? ""}
            onBlur={(e) => saveField("description", e.target.value)}
            rows={3}
            className="w-full border border-ink/20 rounded px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-mono uppercase text-muted mb-1">Status</label>
          <select
            value={production.status}
            onChange={(e) => saveField("status", e.target.value)}
            className="border border-ink/20 rounded px-3 py-2 text-sm"
          >
            <option value="draft">Draft (not visible to public)</option>
            <option value="published">Published</option>
            <option value="closed">Closed</option>
          </select>
        </div>
      </section>

      {/* ---- Performances + tiers ---- */}
      <section className="space-y-4">
        <h2 className="font-display text-xl">Performances</h2>
        {message && <p className="text-sm text-maroon">{message}</p>}

        {performances.map((perf) => (
          <div key={perf.id} className="ticket-stub rounded-lg p-5 space-y-4">
            <div>
              <p className="font-display">{perf.label}</p>
              <p className="text-xs text-muted font-mono">
                {new Date(perf.datetime).toLocaleString()} · {perf.venue} · cap {perf.capacity}
              </p>
            </div>

            <div className="space-y-2">
              {perf.ticket_tiers.map((t) => (
                <div key={t.id} className="flex justify-between text-sm border-t border-ink/10 pt-2">
                  <span>
                    {t.label} {t.is_discount_tier && <span className="text-xs text-gold">(discount tier)</span>}
                  </span>
                  <span className="font-mono">
                    ₱{t.price.toFixed(2)} · {t.quantity_available - t.quantity_held} left
                  </span>
                </div>
              ))}
            </div>

            <details className="text-sm">
              <summary className="cursor-pointer font-mono text-xs uppercase text-maroon">
                + Add ticket tier
              </summary>
              <form
                action={(fd) => addTier(perf.id, fd)}
                className="grid sm:grid-cols-2 gap-2 mt-3"
              >
                <input name="label" placeholder="Label (e.g. VIP)" required className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
                <input name="price" type="number" step="0.01" placeholder="Price" required className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
                <input name="quantity_available" type="number" placeholder="Quantity" required className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" name="is_discount_tier" /> Time-limited discount tier
                </label>
                <input name="discount_valid_from" type="datetime-local" className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
                <input name="discount_valid_until" type="datetime-local" className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
                <button className="sm:col-span-2 py-1.5 rounded bg-curtain text-paper text-xs font-mono uppercase">
                  Add tier
                </button>
              </form>
            </details>
          </div>
        ))}

        <details className="ticket-stub rounded-lg p-5">
          <summary className="cursor-pointer font-display">+ Add performance</summary>
          <form action={addPerformance} className="grid sm:grid-cols-2 gap-2 mt-3">
            <input name="label" placeholder="Label (e.g. Matinee - Aug 20)" required className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
            <input name="datetime" type="datetime-local" required className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
            <input name="venue" placeholder="Venue" required className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
            <input name="capacity" type="number" placeholder="Capacity" required className="border border-ink/20 rounded px-2 py-1.5 text-sm" />
            <button className="sm:col-span-2 py-2 rounded bg-curtain text-paper text-sm font-mono uppercase">
              Add performance
            </button>
          </form>
        </details>
      </section>
    </div>
  );
}
