-- UnHype initial schema
-- Principles:
--   * Row-level security (RLS) is enabled on EVERY table. No exceptions.
--   * Clients (anon / authenticated) can only read public, aggregated data
--     and their own personal rows.
--   * All writes that need verification (visits, verdicts, scores, signals)
--     go through edge functions using the service role, never straight from
--     the app.
--   * We store no raw receipt images: only extracted fields and a fingerprint.

create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------------
-- Reference data (public read)
-- ---------------------------------------------------------------------------

create table public.venues (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  google_place_id text unique,
  location        extensions.geography(point, 4326) not null,
  area            text,                      -- e.g. "Banjara Hills"
  gstin           text,                      -- used to match receipts
  status          text not null default 'active'
                    check (status in ('active', 'closed', 'hidden')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index venues_location_idx on public.venues using gist (location);

create table public.dishes (
  id             uuid primary key default gen_random_uuid(),
  canonical_name text not null unique,       -- e.g. "haleem"
  aliases        text[] not null default '{}' -- Telugu / Hindi / Urdu / English spellings
);

create table public.venue_dishes (
  venue_id       uuid not null references public.venues (id) on delete cascade,
  dish_id        uuid not null references public.dishes (id) on delete cascade,
  hype_score     numeric(5, 2),              -- 0-100, relative within the city
  verified_score numeric(5, 2),              -- 0-100, from verified verdicts
  verdict_count  integer not null default 0,
  hype_gap       numeric(6, 2) generated always as (hype_score - verified_score) stored,
  updated_at     timestamptz not null default now(),
  primary key (venue_id, dish_id)
);

create table public.creators (
  id              uuid primary key default gen_random_uuid(),
  platform        text not null check (platform in ('instagram', 'youtube', 'threads', 'other')),
  handle          text not null,
  opted_in        boolean not null default false, -- connected their account to UnHype
  picks_held_up   integer not null default 0,     -- positive-only stat, by design
  picks_total     integer not null default 0,
  unique (platform, handle)
);

create table public.videos (
  id               uuid primary key default gen_random_uuid(),
  platform         text not null check (platform in ('instagram', 'youtube', 'threads', 'other')),
  external_id      text not null,
  url              text not null,
  creator_id       uuid references public.creators (id) on delete set null,
  venue_id         uuid references public.venues (id) on delete set null,
  caption          text,
  metrics          jsonb not null default '{}', -- latest snapshot: views, likes, comments
  analysed_at      timestamptz,
  created_at       timestamptz not null default now(),
  unique (platform, external_id)
);

create table public.claims (
  id          uuid primary key default gen_random_uuid(),
  video_id    uuid not null references public.videos (id) on delete cascade,
  dish_id     uuid references public.dishes (id) on delete set null,
  sentiment   text not null check (sentiment in ('superlative', 'positive', 'neutral', 'negative')),
  quote       text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Personal data (owner-only)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  display_name         text,
  trust_score          numeric(5, 2) not null default 0,  -- service role only
  verified_visit_count integer not null default 0,         -- service role only
  badges               text[] not null default '{}',       -- service role only
  created_at           timestamptz not null default now()
);

create table public.visits (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  venue_id            uuid not null references public.venues (id) on delete cascade,
  location            extensions.geography(point, 4326) not null,  -- captured at check-in only
  visited_at          timestamptz not null,
  proof_method        text not null check (proof_method in ('receipt', 'upi')),
  proof_fingerprint   text not null,       -- perceptual hash; blocks reuse
  proof_fields        jsonb not null default '{}', -- extracted merchant / time / items, no card or phone numbers
  status              text not null default 'pending'
                        check (status in ('pending', 'verified', 'rejected', 'disputed')),
  created_at          timestamptz not null default now(),
  unique (proof_fingerprint)
);
create index visits_user_idx on public.visits (user_id);

create table public.verdicts (
  id          uuid primary key default gen_random_uuid(),
  visit_id    uuid not null references public.visits (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  dish_id     uuid not null references public.dishes (id) on delete cascade,
  label       text not null check (label in ('worth_it', 'overhyped', 'hidden_gem')),
  note        text check (char_length(note) <= 280),
  moderation  text not null default 'pending' check (moderation in ('pending', 'approved', 'held')),
  created_at  timestamptz not null default now(),
  unique (visit_id, dish_id)
);

-- ---------------------------------------------------------------------------
-- Internal data (service role only)
-- ---------------------------------------------------------------------------

create table public.signals (
  id          bigint generated always as identity primary key,
  venue_id    uuid not null references public.venues (id) on delete cascade,
  source      text not null,   -- youtube | instagram | google_places | in_app_asks | queue_reports
  metric      text not null,
  value       numeric not null,
  observed_on date not null default current_date
);
create index signals_venue_idx on public.signals (venue_id, observed_on);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.venues       enable row level security;
alter table public.dishes       enable row level security;
alter table public.venue_dishes enable row level security;
alter table public.creators     enable row level security;
alter table public.videos       enable row level security;
alter table public.claims       enable row level security;
alter table public.profiles     enable row level security;
alter table public.visits       enable row level security;
alter table public.verdicts     enable row level security;
alter table public.signals      enable row level security;

-- Public, read-only reference data
create policy "public read venues"       on public.venues       for select using (status <> 'hidden');
create policy "public read dishes"       on public.dishes       for select using (true);
create policy "public read venue_dishes" on public.venue_dishes for select using (true);
create policy "public read creators"     on public.creators     for select using (true);
create policy "public read videos"       on public.videos       for select using (true);
create policy "public read claims"       on public.claims       for select using (true);

-- Profiles: owners read their own row and may change only display_name
create policy "own profile read"   on public.profiles for select to authenticated using (id = auth.uid());
create policy "own profile update" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated, anon;
grant update (display_name) on public.profiles to authenticated;

-- Visits and verdicts: owners can read and delete their own (DPDP right to erasure).
-- Inserts happen only through the check-in edge function (service role).
create policy "own visits read"     on public.visits   for select to authenticated using (user_id = auth.uid());
create policy "own visits delete"   on public.visits   for delete to authenticated using (user_id = auth.uid());
create policy "own verdicts read"   on public.verdicts for select to authenticated using (user_id = auth.uid());
create policy "own verdicts delete" on public.verdicts for delete to authenticated using (user_id = auth.uid());

-- signals: no policies, so only the service role can touch it.

-- Create a profile row for every new user
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
