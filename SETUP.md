# Act Avenue Ticket Reservation System — Setup

## 1. Create the Supabase project

1. Create a project at supabase.com.
2. In the SQL Editor, run the entire contents of `supabase/schema.sql`. This creates every table, RLS policy, the reference-code generator function, and the `is_staff()` helper used by RLS.
3. Under **Storage**, create three buckets, all **public**:
   - `payment-proofs`
   - `e-tickets`
   - `production-media` (posters/banners)
   (Public read is fine — proof/QR URLs aren't secret, and nothing sensitive like full card numbers should ever be in a proof screenshot. If that's a concern, switch to signed URLs later.)

## 2. Environment variables

Copy `.env.local.example` to `.env.local` and fill in:

```
NEXT_PUBLIC_SUPABASE_URL=        # Project Settings -> API
NEXT_PUBLIC_SUPABASE_ANON_KEY=   # Project Settings -> API
SUPABASE_SERVICE_ROLE_KEY=       # Project Settings -> API (keep secret, server-only)
RESEND_API_KEY=                  # resend.com
EMAIL_FROM=tickets@yourdomain.com
NEXT_PUBLIC_SITE_URL=http://localhost:3000   # your real domain in production
CRON_SECRET=                     # any random string, used to protect the cron route
```

## 3. Create your first admin user

1. In Supabase Auth, invite/create a user with your email (Authentication -> Users -> Add user).
2. In the SQL Editor, promote them to admin:
   ```sql
   insert into profiles (id, role, display_name)
   values ('<the user's uuid from Authentication>', 'admin', 'Your Name');
   ```
3. Sign in at `/admin/login`.

## 4. Seed an organization + a test production

```sql
insert into organizations (name) values ('Act Avenue Theater Workshop') returning id;
-- copy the returned id, then:
insert into productions (organization_id, title, slug, description, status)
values ('<org id>', 'Kwentuhog: A Bedtime Story', 'kwentuhog', 'A bedtime story for grown-ups.', 'published')
returning id;

insert into performances (production_id, label, datetime, venue, capacity)
values ('<production id>', 'Opening Night', '2026-10-03 19:00:00+08', 'NCCA Intramuros', 100)
returning id;

insert into ticket_tiers (performance_id, label, price, quantity_available)
values
  ('<performance id>', 'VIP', 800, 20),
  ('<performance id>', 'Regular', 500, 80);
```

Visit `/productions/kwentuhog` to see it live.

(The admin UI currently supports viewing/managing reservations, manual walk-in registration, and check-in — creating productions/performances/tiers/promo codes is still SQL-only; see "What's left" below.)

## 5. Run it

```
npm install
npm run dev
```

## 6. Wire up the hold-expiry cron

In production, call `POST /api/cron/hold-expiry` with header `Authorization: Bearer <CRON_SECRET>` on a schedule (every 30 min is reasonable). On Vercel, add to `vercel.json`:

```json
{
  "crons": [{ "path": "/api/cron/hold-expiry", "schedule": "*/30 * * * *" }]
}
```
Vercel Cron doesn't send custom headers, so if you use it, adjust the route to check a query param or Vercel's built-in cron auth instead of a manually-set bearer header — or trigger it from Supabase's pg_cron + `pg_net` calling the route with the header instead.

## What's built

- Public: browse a production, pick a performance/tier, cart, checkout with inline payment-proof upload, promo codes, reference-code/QR e-ticket status page, reupload flow for rejected bookings.
- Admin: login, reservations dashboard (all statuses, approve/reject/reopen/resend-email), productions/performances/ticket-tiers editor (banner/poster upload, description, status, add performances and tiers inline), promo code manager, manual walk-in registration (email optional), door check-in by reference code or name.
- Backend: full schema with RLS, pricing/discount-exclusivity logic, 3-stage email flow via Resend, QR generation, 24h hold expiry + reminder cron.

## What's left (natural next steps)

- Editing/deleting individual performances and ticket tiers from the UI (creation and viewing are there; the API routes for update/delete already exist at `/api/admin/performances/[id]` and `/api/admin/tiers/[id]`, just no edit form yet — only add-new and delete-guard-checks are wired).
- Sales summary/reporting dashboard.
- Phase 2: buyer accounts (`reservations.profile_id` is already wired for this — see the MVP doc), actor setcards, production-credit tagging.
