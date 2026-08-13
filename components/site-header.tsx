import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="bg-curtain text-paper">
      <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between">
        <Link href="/" className="font-display italic text-xl tracking-wide text-gold-bright">
          Act Avenue
        </Link>
        <Link
          href="/cart"
          className="font-mono text-sm uppercase tracking-widest text-paper/80 hover:text-gold-bright transition-colors"
        >
          Cart
        </Link>
      </div>
    </header>
  );
}
