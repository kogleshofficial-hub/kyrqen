begin;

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
  v_now timestamptz;
  v_inserted integer;
  v_allowed boolean := false;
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

  v_now := pg_catalog.clock_timestamp();

  insert into public.public_demo_rate_limits (
    key_hash,
    window_started_at,
    request_count,
    last_seen_at
  )
  values (p_key_hash, v_now, 1, v_now)
  on conflict (key_hash) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    v_window_started_at := v_now;
    v_request_count := 1;
    v_allowed := true;
  else
    select window_started_at, request_count
      into v_window_started_at, v_request_count
      from public.public_demo_rate_limits
     where key_hash = p_key_hash
     for update;

    if not found then
      raise exception using errcode = '40001', message = 'Rate-limit row could not be locked.';
    end if;

    v_now := pg_catalog.clock_timestamp();

    if v_window_started_at + pg_catalog.make_interval(secs => p_window_seconds) <= v_now then
      update public.public_demo_rate_limits
         set window_started_at = v_now,
             request_count = 1,
             last_seen_at = v_now
       where key_hash = p_key_hash;
      v_window_started_at := v_now;
      v_request_count := 1;
      v_allowed := true;
    elsif v_request_count < p_limit then
      update public.public_demo_rate_limits
         set request_count = request_count + 1,
             last_seen_at = v_now
       where key_hash = p_key_hash
      returning request_count into v_request_count;
      v_allowed := true;
    else
      update public.public_demo_rate_limits
         set last_seen_at = v_now
       where key_hash = p_key_hash;
      v_allowed := false;
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'allowed', v_allowed,
    'remaining', greatest(p_limit - v_request_count, 0),
    'reset_at', v_window_started_at + pg_catalog.make_interval(secs => p_window_seconds)
  );
end;
$function$;

revoke all on function private.claim_public_demo_rate_limit_impl(text, integer, integer)
  from public, anon, authenticated;
grant execute on function private.claim_public_demo_rate_limit_impl(text, integer, integer)
  to service_role;

commit;