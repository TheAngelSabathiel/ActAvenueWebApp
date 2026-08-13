-- Theater Ticketing MVP schema
-- Run this in the Supabase SQL editor, or via `supabase db push` if using the CLI.

create extension if not exists "pgcrypto";

-- ============================================================
-- ORGANIZATIONS
-- ============================================================
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  created_at timestamptz not null default now()
);

-- ============================================================
-- PROFILES (seam for future actor/buyer accounts, Phase 2)
-- ============================================================
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'public' check (role in ('admin', 'organizer', 'actor', 'public')),
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- ============================================================
-- PRODUCTIONS
-- ============================================================
create table productions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id) on delete cascade,
  title text not null,
  slug text not null unique,
  description text,
  poster_url text,
  banner_url text,
  status text not null default 'draft' check (status in ('draft', 'published', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index productions_org_idx on productions (organization_id);
create index productions_slug_idx on productions (slug);

-- ============================================================
-- PERFORMANCES (one production, multiple show dates/times)
-- ============================================================
create table performances (
  id uuid primary key default gen_random_uuid(),
  production_id uuid not null references productions (id) on delete cascade,
  label text not null,
  datetime timestamptz not null,
  venue text not null,
  capacity integer not null check (capacity >= 0),
  created_at timestamptz not null default now()
);

create index performances_production_idx on performances (production_id);

-- ============================================================
-- TICKET TIERS (VIP / Regular / Discounted, scoped per performance)
-- ============================================================
create table ticket_tiers (
  id uuid primary key default gen_random_uuid(),
  performance_id uuid not null references performances (id) on delete cascade,
  label text not null,
  price numeric(10, 2) not null check (price >= 0),
  quantity_available integer not null check (quantity_available >= 0),
  quantity_held integer not null default 0 check (quantity_held >= 0),
  is_discount_tier boolean not null default false,
  discount_valid_from timestamptz,
  discount_valid_until timestamptz,
  created_at timestamptz not null default now()
);

create index ticket_tiers_performance_idx on ticket_tiers (performance_id);

-- ============================================================
-- PROMO CODES
-- ============================================================
create table promo_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id) on delete cascade,
  code text not null,
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value numeric(10, 2) not null check (discount_value >= 0),
  applies_to_production_id uuid references productions (id) on delete cascade,
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  max_uses integer,
  times_used integer not null default 0,
  created_at timestamptz not null default now(),
  unique (organization_id, code)
);

-- ============================================================
-- CARTS + CART ITEMS (session-based, survives closed tabs)
-- ============================================================
create table carts (
  id uuid primary key default gen_random_uuid(),
  session_token text not null unique,
  email text,
  status text not null default 'active' check (status in ('active', 'converted', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

create table cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references carts (id) on delete cascade,
  performance_id uuid not null references performances (id) on delete cascade,
  ticket_tier_id uuid not null references ticket_tiers (id) on delete cascade,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now()
);

create index cart_items_cart_idx on cart_items (cart_id);

-- ============================================================
-- RESERVATIONS + RESERVATION ITEMS
-- No hard deletes: every booking (public or admin) stays forever,
-- statuses model the lifecycle instead.
-- ============================================================
create table reservations (
  id uuid primary key default gen_random_uuid(),
  production_id uuid not null references productions (id) on delete restrict,
  performance_id uuid not null references performances (id) on delete restrict,
  reference_code text not null unique,

  -- nullable fk for future buyer-account linking (Phase 2) -- see MVP doc
  profile_id uuid references profiles (id),

  buyer_name text not null,
  buyer_email text, -- required for public checkout at the app layer, optional for admin_manual walk-ins
  buyer_phone text,

  promo_code_id uuid references promo_codes (id),
  subtotal numeric(10, 2) not null default 0,
  discount_amount numeric(10, 2) not null default 0,
  total numeric(10, 2) not null default 0,

  payment_status text not null default 'pending_review'
    check (payment_status in ('pending_review', 'confirmed', 'rejected', 'expired')),
  booking_source text not null default 'public' check (booking_source in ('public', 'admin_manual')),

  payment_proof_url text,
  qr_code_url text,

  booking_email_sent_at timestamptz,
  approval_email_sent_at timestamptz,
  rejection_email_sent_at timestamptz,
  reminder_email_sent_at timestamptz,

  rejection_reason text,
  reopened_at timestamptz,

  hold_expires_at timestamptz,
  checked_in boolean not null default false,
  checked_in_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reservations_production_idx on reservations (production_id);
create index reservations_performance_idx on reservations (performance_id);
create index reservations_status_idx on reservations (payment_status);
create index reservations_buyer_email_idx on reservations (buyer_email);
create index reservations_profile_idx on reservations (profile_id);
create index reservations_reference_idx on reservations (reference_code);

create table reservation_items (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references reservations (id) on delete cascade,
  ticket_tier_id uuid not null references ticket_tiers (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10, 2) not null
);

create index reservation_items_reservation_idx on reservation_items (reservation_id);

-- ============================================================
-- updated_at trigger helper
-- ============================================================
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger productions_set_updated_at
  before update on productions
  for each row execute function set_updated_at();

create trigger reservations_set_updated_at
  before update on reservations
  for each row execute function set_updated_at();

-- ============================================================
-- REFERENCE CODE GENERATOR (short, human-readable at the door)
-- ============================================================
create or replace function generate_reference_code()
returns text as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no O/0/I/1 ambiguity
  result text := '';
  i integer;
begin
  for i in 1..7 loop
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  end loop;
  return result;
end;
$$ language plpgsql;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table organizations enable row level security;
alter table profiles enable row level security;
alter table productions enable row level security;
alter table performances enable row level security;
alter table ticket_tiers enable row level security;
alter table promo_codes enable row level security;
alter table carts enable row level security;
alter table cart_items enable row level security;
alter table reservations enable row level security;
alter table reservation_items enable row level security;

-- Helper: is the current user staff (admin/organizer)?
create or replace function is_staff()
returns boolean as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and role in ('admin', 'organizer')
  );
$$ language sql stable security definer;

-- Public can read published productions / their performances / tiers.
create policy "public read published productions"
  on productions for select
  using (status = 'published' or is_staff());

create policy "staff write productions"
  on productions for all
  using (is_staff()) with check (is_staff());

create policy "public read performances of published productions"
  on performances for select
  using (
    is_staff() or exists (
      select 1 from productions
      where productions.id = performances.production_id
      and productions.status = 'published'
    )
  );

create policy "staff write performances"
  on performances for all
  using (is_staff()) with check (is_staff());

create policy "public read ticket tiers"
  on ticket_tiers for select
  using (
    is_staff() or exists (
      select 1 from performances
      join productions on productions.id = performances.production_id
      where performances.id = ticket_tiers.performance_id
      and productions.status = 'published'
    )
  );

create policy "staff write ticket tiers"
  on ticket_tiers for all
  using (is_staff()) with check (is_staff());

-- Promo codes: validated server-side only (service role), never exposed to anon directly.
create policy "staff manage promo codes"
  on promo_codes for all
  using (is_staff()) with check (is_staff());

-- Carts/cart items/reservations are written via server routes using the service role,
-- so anon RLS here just blocks direct client access to other people's data.
create policy "staff read all reservations"
  on reservations for select
  using (is_staff() or profile_id = auth.uid());

create policy "staff write reservations"
  on reservations for all
  using (is_staff()) with check (is_staff());

create policy "staff read reservation items"
  on reservation_items for select
  using (
    is_staff() or exists (
      select 1 from reservations
      where reservations.id = reservation_items.reservation_id
      and reservations.profile_id = auth.uid()
    )
  );

create policy "staff write reservation items"
  on reservation_items for all
  using (is_staff()) with check (is_staff());

create policy "staff manage organizations"
  on organizations for all
  using (is_staff()) with check (is_staff());

create policy "users read own profile"
  on profiles for select
  using (id = auth.uid() or is_staff());

create policy "users update own profile"
  on profiles for update
  using (id = auth.uid());

-- carts / cart_items: no RLS-based public policy — all cart mutation goes through
-- server route handlers using the service role key, keyed by the session_token cookie.
