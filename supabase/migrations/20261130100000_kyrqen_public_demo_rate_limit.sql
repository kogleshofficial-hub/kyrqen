begin;

create table if not exists public.public_demo_rate_limits (
  key_hash character(64) primary key
    check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null
    check (request_count >= 1 and request_count <= 100),
  last_seen_at timestamptz not null default now()
);

alter table public.public_demo_rate_limits enable row level security;
alter table public.public_demo_rate_limits force row level security;

revoke all on table public.public_demo_rate_limits from public, anon, authenticated;
grant all on table public.public_demo_rate_limits to service_role;

create or replace function private.claim_public_demo_rate_limit_impl(
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_window_started_at timestamptz;
  v_request_count integer;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role required.';
  end if;

  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid rate-limit key.';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 10
     or p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception using errcode = '22023', message = 'Invalid rate-limit policy.';
  end if;

  insert into public.public_demo_rate_limits as current_window (
    key_hash,
    window_started_at,
    request_count,
    last_seen_at
  )
  values (p_key_hash, v_now, 1, v_now)
  on conflict (key_hash) do update
    set window_started_at = case
          when current_window.window_started_at
               + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
            then v_now
          else current_window.window_started_at
        end,
        request_count = case
          when current_window.window_started_at
               + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
            then 1
          when current_window.request_count < p_limit
            then current_window.request_count + 1
          else current_window.request_count
        end,
        last_seen_at = v_now
  returning window_started_at, request_count
       into v_window_started_at, v_request_count;

  return pg_catalog.jsonb_build_object(
    'allowed', v_request_count <= p_limit,
    'remaining', greatest(p_limit - v_request_count, 0),
    'reset_at', v_window_started_at + pg_catalog.make_interval(secs => p_window_seconds)
  );
end;
$function$;

revoke all on function private.claim_public_demo_rate_limit_impl(text, integer, integer)
  from public, anon, authenticated;
grant execute on function private.claim_public_demo_rate_limit_impl(text, integer, integer)
  to service_role;

create or replace function public.claim_public_demo_rate_limit(
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.claim_public_demo_rate_limit_impl(
    p_key_hash,
    p_limit,
    p_window_seconds
  );
$function$;

revoke all on function public.claim_public_demo_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.claim_public_demo_rate_limit(text, integer, integer)
  to service_role;

comment on table public.public_demo_rate_limits is
  'Service-role-only HMAC-keyed rate-limit windows for the no-storage public document demonstration. No raw IP addresses are stored.';

commit;
