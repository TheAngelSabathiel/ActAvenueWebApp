import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/admin/login");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();

  if (!profile || !["admin", "organizer"].includes(profile.role)) {
    redirect("/admin/login");
  }

  return (
    <div className="min-h-screen bg-paper">
      <header className="bg-curtain text-paper">
        <nav className="mx-auto max-w-6xl px-6 py-4 flex items-center gap-6 font-mono text-sm uppercase tracking-wide">
          <span className="text-gold-bright font-display italic text-base normal-case tracking-normal mr-4">
            Act Avenue Admin
          </span>
          <Link href="/admin/reservations" className="hover:text-gold-bright">
            Reservations
          </Link>
          <Link href="/admin/productions" className="hover:text-gold-bright">
            Productions
          </Link>
          <Link href="/admin/promo-codes" className="hover:text-gold-bright">
            Promo codes
          </Link>
          <Link href="/admin/new-reservation" className="hover:text-gold-bright">
            New reservation
          </Link>
          <Link href="/admin/checkin" className="hover:text-gold-bright">
            Check-in
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
    </div>
  );
}
