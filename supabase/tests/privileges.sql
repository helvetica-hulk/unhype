-- Database security tests. Run against a fresh local database after migrations:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/privileges.sql
-- Any failed check raises an exception and fails CI.

do $$
declare r record;
begin
  -- Every table in public has row-level security
  for r in select relname from pg_class
           where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity loop
    raise exception 'table public.% has no row-level security', r.relname;
  end loop;

  -- Clients can't call internal functions
  for r in select p.proname, p.oid from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('record_check_in', 'bump_request_counter', 'venue_distance_m', 'handle_new_user') loop
    if has_function_privilege('anon', r.oid, 'EXECUTE') or has_function_privilege('authenticated', r.oid, 'EXECUTE') then
      raise exception 'clients can execute public.%', r.proname;
    end if;
  end loop;

  -- GSTIN hidden, other venue columns readable
  if has_column_privilege('anon', 'public.venues', 'gstin', 'SELECT') then
    raise exception 'anon can read venues.gstin';
  end if;
  if not has_column_privilege('anon', 'public.venues', 'name', 'SELECT') then
    raise exception 'anon cannot read venues.name';
  end if;

  -- Users can only change their display name
  if has_column_privilege('authenticated', 'public.profiles', 'trust_score', 'UPDATE') then
    raise exception 'authenticated can update profiles.trust_score';
  end if;
end $$;

-- Behaviour: run as a real signed-in user inside a transaction we roll back.
begin;

insert into auth.users (id, instance_id, aud, role, email)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'test@example.com'),
       ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'other@example.com');
insert into public.venues (id, name, location, gstin)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Test Cafe', 'SRID=4326;POINT(78.47 17.36)', '36ABCDE1234F1Z5');
insert into public.dishes (id, canonical_name) values ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'test haleem');

do $$
declare res jsonb;
begin
  -- profile auto-created
  if not exists (select 1 from public.profiles where id = '11111111-1111-1111-1111-111111111111') then
    raise exception 'profile not created for new user';
  end if;

  res := public.record_check_in('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    17.36, 78.47, now(), 'receipt', 'fp-12345678', 'key-1', '{}'::jsonb,
    '[{"dish_id": "dddddddd-dddd-dddd-dddd-dddddddddddd", "label": "worth_it", "note": ""}]'::jsonb);
  if res->>'status' <> 'pending' then raise exception 'new user check-in should be pending, got %', res; end if;

  -- same receipt from another user is refused
  res := public.record_check_in('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    17.36, 78.47, now(), 'receipt', 'fp-other-123', 'key-1', '{}'::jsonb,
    '[{"dish_id": "dddddddd-dddd-dddd-dddd-dddddddddddd", "label": "overhyped", "note": ""}]'::jsonb);
  if res->>'error' <> 'receipt_already_used' then raise exception 'receipt reuse not blocked: %', res; end if;

  -- second check-in at the same venue the same day is refused
  res := public.record_check_in('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    17.36, 78.47, now(), 'receipt', 'fp-22222222', 'key-2', '{}'::jsonb,
    '[{"dish_id": "dddddddd-dddd-dddd-dddd-dddddddddddd", "label": "worth_it", "note": ""}]'::jsonb);
  if res->>'error' <> 'already_checked_in_today' then raise exception 'venue/day limit not enforced: %', res; end if;
end $$;

-- An unknown dish rolls back everything, including the receipt key
do $$
begin
  begin
    perform public.record_check_in('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      17.36, 78.47, now(), 'receipt', 'fp-33333333', 'key-3', '{}'::jsonb,
      '[{"dish_id": "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee", "label": "worth_it", "note": ""}]'::jsonb);
    raise exception 'unknown dish was accepted';
  exception when foreign_key_violation then null;
  end;
  if exists (select 1 from public.receipt_keys where key = 'key-3') then
    raise exception 'receipt key kept after failed check-in';
  end if;
end $$;

-- RLS: a user sees only their own visits; anon sees none
set local role authenticated;
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
do $$
begin
  if (select count(*) from public.visits) <> 0 then raise exception 'user can see another user''s visits'; end if;
end $$;
reset role;
set local role anon;
do $$
begin
  if (select count(*) from public.verdicts) <> 0 then raise exception 'anon can see verdicts'; end if;
  begin
    perform gstin from public.venues;
    raise exception 'anon could select gstin';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
\echo 'All database security tests passed'
