-- Geo helpers used by the app and the check-in function.

-- Venues near a point, nearest first. Runs with the caller's rights, so RLS
-- on venues still applies (hidden venues never show).
create or replace function public.venues_near(lat double precision, lng double precision, radius_m integer default 2000)
returns table (id uuid, name text, area text, distance_m double precision)
language sql stable security invoker set search_path = '' as $$
  select v.id, v.name, v.area,
         extensions.st_distance(v.location, extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) as distance_m
  from public.venues v
  where extensions.st_dwithin(v.location, extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography, least(radius_m, 20000))
  order by distance_m
  limit 50;
$$;

-- Distance in metres from a point to one venue. Service role only (used by check-in).
create or replace function public.venue_distance_m(venue uuid, lat double precision, lng double precision)
returns double precision
language sql stable security invoker set search_path = '' as $$
  select extensions.st_distance(v.location, extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography)
  from public.venues v where v.id = venue;
$$;
revoke execute on function public.venue_distance_m(uuid, double precision, double precision) from public, anon, authenticated;
grant execute on function public.venue_distance_m(uuid, double precision, double precision) to service_role;
