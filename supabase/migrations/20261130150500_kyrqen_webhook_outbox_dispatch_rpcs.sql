begin;

create or replace function private.claim_kyrqen_webhook_outbox_impl(p_limit integer default 25)
returns table(
  id uuid,
  organization_id uuid,
  endpoint_id uuid,
  event_type text,
  payload jsonb,
  attempt_count smallint
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role required.';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception using errcode = '22023', message = 'Webhook outbox batch size is invalid.';
  end if;

  return query
  with candidates as (
    select o.id
    from public.organization_webhook_outbox o
    where (
      o.delivery_status in ('queued','retry')
      and o.next_attempt_at <= pg_catalog.now()
    ) or (
      o.delivery_status = 'processing'
      and o.locked_at < pg_catalog.now() - interval '5 minutes'
    )
    order by o.next_attempt_at asc,o.created_at asc
    for update skip locked
    limit p_limit
  )
  update public.organization_webhook_outbox o
     set delivery_status = 'processing',
         locked_at = pg_catalog.now(),
         attempt_count = least(o.attempt_count + 1,20)
    from candidates c
   where o.id = c.id
  returning o.id,o.organization_id,o.endpoint_id,o.event_type,o.payload,o.attempt_count;
end;
$function$;

create or replace function private.finish_kyrqen_webhook_delivery_impl(
  p_outbox_id uuid,
  p_success boolean,
  p_http_status integer,
  p_error_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row public.organization_webhook_outbox%rowtype;
  v_delay_seconds integer;
  v_final_status text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role required.';
  end if;
  if p_outbox_id is null then
    raise exception using errcode = '22023', message = 'Outbox identifier is required.';
  end if;

  select * into v_row
    from public.organization_webhook_outbox o
   where o.id = p_outbox_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Webhook delivery was not found.';
  end if;
  if v_row.delivery_status = 'delivered' then
    return pg_catalog.jsonb_build_object('success',true,'status','delivered','duplicate',true);
  end if;

  if p_success then
    v_final_status := 'delivered';
    update public.organization_webhook_outbox
       set delivery_status = 'delivered',
           delivered_at = pg_catalog.now(),
           locked_at = null,
           last_http_status = p_http_status,
           last_error_code = null
     where id=p_outbox_id;

    update public.organization_webhook_endpoints
       set last_success_at = pg_catalog.now()
     where id=v_row.endpoint_id;
  else
    v_final_status := case when v_row.attempt_count >= 8 then 'failed' else 'retry' end;
    v_delay_seconds := least(3600, 30 * (2 ^ greatest(v_row.attempt_count - 1,0))::integer);

    update public.organization_webhook_outbox
       set delivery_status = v_final_status,
           locked_at = null,
           next_attempt_at = case
             when v_final_status = 'retry' then pg_catalog.now() + pg_catalog.make_interval(secs => v_delay_seconds)
             else next_attempt_at
           end,
           last_http_status = p_http_status,
           last_error_code = pg_catalog.left(coalesce(p_error_code,'delivery_failed'),120)
     where id=p_outbox_id;

    update public.organization_webhook_endpoints
       set last_failure_at = pg_catalog.now()
     where id=v_row.endpoint_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'success',p_success,
    'status',v_final_status,
    'attempt_count',v_row.attempt_count
  );
end;
$function$;

revoke all on function private.claim_kyrqen_webhook_outbox_impl(integer)
  from public,anon,authenticated;
grant execute on function private.claim_kyrqen_webhook_outbox_impl(integer)
  to service_role;
revoke all on function private.finish_kyrqen_webhook_delivery_impl(uuid,boolean,integer,text)
  from public,anon,authenticated;
grant execute on function private.finish_kyrqen_webhook_delivery_impl(uuid,boolean,integer,text)
  to service_role;

create or replace function public.claim_kyrqen_webhook_outbox(p_limit integer default 25)
returns table(
  id uuid,
  organization_id uuid,
  endpoint_id uuid,
  event_type text,
  payload jsonb,
  attempt_count smallint
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.claim_kyrqen_webhook_outbox_impl(p_limit);
$function$;

create or replace function public.finish_kyrqen_webhook_delivery(
  p_outbox_id uuid,p_success boolean,p_http_status integer,p_error_code text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.finish_kyrqen_webhook_delivery_impl(
    p_outbox_id,p_success,p_http_status,p_error_code
  );
$function$;

revoke all on function public.claim_kyrqen_webhook_outbox(integer)
  from public,anon,authenticated;
grant execute on function public.claim_kyrqen_webhook_outbox(integer)
  to service_role;
revoke all on function public.finish_kyrqen_webhook_delivery(uuid,boolean,integer,text)
  from public,anon,authenticated;
grant execute on function public.finish_kyrqen_webhook_delivery(uuid,boolean,integer,text)
  to service_role;

commit;