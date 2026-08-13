import { createClient } from "@/lib/supabase/server";
import { isTierDiscountActive } from "@/lib/pricing";
import type { ProductionWithPerformances, TicketTier } from "@/types/database";

export async function getProductionBySlug(slug: string): Promise<ProductionWithPerformances | null> {
  const supabase = await createClient();

  const { data: production } = await supabase
    .from("productions")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .single();

  if (!production) return null;

  const { data: performances } = await supabase
    .from("performances")
    .select("*, ticket_tiers(*)")
    .eq("production_id", production.id)
    .order("datetime", { ascending: true });

  const performancesWithAvailability = (performances ?? []).map((perf) => ({
    ...perf,
    ticket_tiers: (perf.ticket_tiers ?? []).map((tier: TicketTier) => ({
      ...tier,
      remaining: tier.quantity_available - tier.quantity_held,
      discount_active: isTierDiscountActive(tier),
    })),
  }));

  return { ...production, performances: performancesWithAvailability };
}
