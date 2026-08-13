"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Production = {
  id: string;
  title: string;
  slug: string;
  status: string;
  poster_url: string | null;
};

export default function AdminProductionsPage() {
  const [productions, setProductions] = useState<Production[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTitle, setNewTitle] = useState("");
  const [orgId, setOrgId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/admin/productions");
    const data = await res.json();
    setProductions(data.productions ?? []);
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  async function createProduction(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    const res = await fetch("/api/admin/productions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle, organization_id: orgId }),
    });
    const data = await res.json();
    setCreating(false);
    if (!res.ok) {
      setError(data.error);
      return;
    }
    setNewTitle("");
    load();
  }

  return (
    <div>
      <h1 className="font-display text-3xl mb-6">Productions</h1>

      <form onSubmit={createProduction} className="ticket-stub rounded-lg p-5 mb-8 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-mono uppercase text-muted mb-1">Organization ID</label>
          <input
            value={orgId}
            onChange={(e) => setOrgId(e.target.value)}
            placeholder="uuid"
            required
            className="border border-ink/20 rounded px-3 py-2 text-sm w-64"
          />
        </div>
        <div>
          <label className="block text-xs font-mono uppercase text-muted mb-1">Title</label>
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New production title"
            required
            className="border border-ink/20 rounded px-3 py-2 text-sm w-72"
          />
        </div>
        <button
          disabled={creating}
          className="px-4 py-2 rounded bg-curtain text-paper text-sm font-mono uppercase"
        >
          {creating ? "Creating…" : "Create"}
        </button>
        {error && <p className="text-sm text-maroon w-full">{error}</p>}
      </form>

      {loading && <p className="text-muted">Loading…</p>}

      <div className="grid sm:grid-cols-2 gap-4">
        {productions.map((p) => (
          <Link
            key={p.id}
            href={`/admin/productions/${p.id}`}
            className="ticket-stub rounded-lg p-5 block hover:shadow-md transition-shadow"
          >
            <span
              className={`inline-block px-2 py-0.5 rounded-full text-xs font-mono uppercase mb-2 ${
                p.status === "published" ? "bg-green-100 text-green-800" : "bg-ink/10 text-ink/60"
              }`}
            >
              {p.status}
            </span>
            <p className="font-display text-lg">{p.title}</p>
            <p className="text-xs text-muted font-mono">/{p.slug}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
