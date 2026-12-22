-- Hardening after the first independent security review.

-- 1. Hide GSTIN (used to verify receipts) from clients: column-level select grants.
revoke select on public.venues from anon, authenticated;
grant select (id, name, google_place_id, location, area, status, created_at, updated_at)
  on public.venues to anon, authenticated;

-- 2. Small fixes
alter table public.profiles add constraint display_name_length check (char_length(display_name) <= 50);
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 3. Visits: new check-ins start as pending; duplicate receipts are caught by a
--    server-computed key kept in a tombstone table that survives visit deletion.
alter table public.visits drop constraint visits_proof_fingerprint_key;
alter table public.visits add column receipt_key text;
create index visits_user_day_idx on public.visits (user_id, created_at);

create table public.receipt_keys (
  key        text primary key,          -- sha256 of venue | GSTIN | receipt minute | total
  created_at timestamptz not null default now()
);
alter table public.receipt_keys enable row level security;  -- no policies: service role only

-- Failed attempts are logged separately so they never burn a receipt or the daily limit.
create table public.checkin_rejections (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  venue_id   uuid references public.venues (id) on delete set null,
  reasons    text[] not null,
  created_at timestamptz not null default now()
);
alter table public.checkin_rejections enable row level security;  -- service role only

-- 4. Per-user request counters (rate limits and one demand "ask" per user, venue and day).
create table public.request_counters (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind    text not null,
  day     date not null default current_date,
  count   integer not null default 0,
  primary key (user_id, kind, day)
);
alter table public.request_counters enable row level security;  -- service role only

create table public.venue_asks (
  user_id  uuid not null references auth.users (id) on delete cascade,
  venue_id uuid not null references public.venues (id) on delete cascade,
  day      date not null default current_date,
  primary key (user_id, venue_id, day)
);
alter table public.venue_asks enable row level security;  -- service role only

-- Returns true if the caller is still under the limit (and counts this request).
create function public.bump_request_counter(p_user uuid, p_kind text, p_limit integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare c integer;
begin
  insert into public.request_counters (user_id, kind) values (p_user, p_kind)
  on conflict (user_id, kind, day) do update set count = public.request_counters.count + 1
  returning count into c;
  return c < p_limit;
end;
$$;
revoke execute on function public.bump_request_counter(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.bump_request_counter(uuid, text, integer) to service_role;

-- 5. Record a passing check-in and its verdicts in ONE transaction.
--    Serialised per user, so parallel requests can't beat the limits.
create function public.record_check_in(
  p_user uuid, p_venue uuid, p_lat double precision, p_lng double precision,
  p_visited_at timestamptz, p_method text, p_fingerprint text, p_receipt_key text,
  p_fields jsonb, p_verdicts jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_visit uuid;
  v_status text;
  v_trust numeric;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));

  if (select count(*) from public.visits
      where user_id = p_user and status <> 'rejected' and created_at > now() - interval '24 hours') >= 5 then
    return jsonb_build_object('error', 'daily_limit_reached');
  end if;

  if exists (select 1 from public.visits
             where user_id = p_user and venue_id = p_venue and status <> 'rejected'
               and created_at > now() - interval '20 hours') then
    return jsonb_build_object('error', 'already_checked_in_today');
  end if;

  insert into public.receipt_keys (key) values (p_receipt_key) on conflict do nothing;
  if not found then
    return jsonb_build_object('error', 'receipt_already_used');
  end if;

  -- New accounts start as pending; trusted accounts (e.g. founding eaters) count straight away.
  select trust_score into v_trust from public.profiles where id = p_user;
  v_status := case when coalesce(v_trust, 0) >= 50 then 'verified' else 'pending' end;

  insert into public.visits (user_id, venue_id, location, visited_at, proof_method,
                             proof_fingerprint, receipt_key, proof_fields, status)
  values (p_user, p_venue,
          extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
          p_visited_at, p_method, p_fingerprint, p_receipt_key, p_fields, v_status)
  returning id into v_visit;

  insert into public.verdicts (visit_id, user_id, dish_id, label, note, moderation)
  select v_visit, p_user, (v->>'dish_id')::uuid, v->>'label', nullif(v->>'note', ''),
         case when coalesce(v->>'note', '') = '' then 'approved' else 'pending' end
  from jsonb_array_elements(p_verdicts) v;

  return jsonb_build_object('visit_id', v_visit, 'status', v_status);
end;
$$;
revoke execute on function public.record_check_in(uuid, uuid, double precision, double precision, timestamptz, text, text, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_check_in(uuid, uuid, double precision, double precision, timestamptz, text, text, text, jsonb, jsonb)
  to service_role;

-- Functions created by earlier migrations: make sure PUBLIC can't execute them by default.
revoke execute on function public.venue_distance_m(uuid, double precision, double precision) from public;
