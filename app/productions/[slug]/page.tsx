import { notFound } from "next/navigation";
import Image from "next/image";
import { getProductionBySlug } from "@/lib/data/productions";
import { PerformancePicker } from "@/components/performance-picker";
import { SiteHeader } from "@/components/site-header";

export default async function ProductionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const production = await getProductionBySlug(slug);

  if (!production) notFound();

  return (
    <>
      <SiteHeader />

      {/* Hero: banner is admin-editable per the MVP spec */}
      <section className="relative bg-curtain text-paper">
        {production.banner_url && (
          <div className="absolute inset-0 opacity-40">
            <Image
              src={production.banner_url}
              alt=""
              fill
              className="object-cover"
              priority
            />
          </div>
        )}
        <div className="relative mx-auto max-w-5xl px-6 py-20 flex flex-col md:flex-row gap-10 items-end">
          {production.poster_url && (
            <Image
              src={production.poster_url}
              alt={`${production.title} poster`}
              width={220}
              height={320}
              className="rounded-md shadow-2xl border border-gold/30"
            />
          )}
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-bright mb-3">
              Act Avenue Theater Workshop
            </p>
            <h1 className="font-display italic text-4xl md:text-5xl leading-tight">
              {production.title}
            </h1>
          </div>
        </div>
      </section>

      <main className="flex-1 mx-auto max-w-5xl w-full px-6 py-12 space-y-12">
        {production.description && (
          <p className="max-w-2xl text-ink/80 leading-relaxed">{production.description}</p>
        )}

        <div>
          <h2 className="font-display text-2xl mb-6 flex items-center gap-3">
            <span className="w-8 h-px bg-gold" />
            Performances &amp; tickets
          </h2>
          <PerformancePicker performances={production.performances} />
        </div>
      </main>
    </>
  );
}
