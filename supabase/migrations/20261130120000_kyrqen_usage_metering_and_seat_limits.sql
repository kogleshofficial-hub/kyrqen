begin;

alter table public.organizations
  add column if not exists plan_tier text not null default 'starter_free'
    check (plan_tier in ('starter_free','growth','enterprise')),
  add column if not exists retention_days smallint not null default 90
    check (retention_days in (30,90,365));

create table if not exists public.organization_usage_monthly (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  usage_month date not null,
  packets_processed integer not null default 0 check (packets_processed >= 0),
  ocr_pages_used integer not null default 0 check (ocr_pages_used >= 0),
  active_seats integer not null default 0 check (active_seats >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id, usage_month),
  check (extract(day from usage_month) = 1)
);

alter table public.organization_usage_monthly enable row level security;
alter table public.organization_usage_monthly force row level security;
revoke all on public.organization_usage_monthly from public, anon, authenticated;
grant select on public.organization_usage_monthly to authenticated;
create policy organization_usage_monthly_select
on public.organization_usage_monthly
for select
to authenticated
using (private.is_org_member(organization_id));

create table if not exists public.organization_usage_reservations (
  organization_id uuid not null,
  reservation_id uuid not null,
  usage_month date not null,
  status text not null default 'reserved'
    check (status in ('reserved','committed','released')),
  ocr_pages integer not null default 0 check (ocr_pages >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, reservation_id),
  foreign key (organization_id, usage_month)
    references public.organization_usage_monthly(organization_id, usage_month)
    on delete cascade
);

alter table public.organization_usage_reservations enable row level security;
alter table public.organization_usage_reservations force row level security;
revoke all on public.organization_usage_reservations from public, anon, authenticated;
grant all on public.organization_usage_reservations to service_role;

create index if not exists organization_usage_monthly_updated_idx
  on public.organization_usage_monthly(updated_at desc);

create or replace function private.plan_limits(p_plan_tier text)
returns table(packet_limit integer, ocr_page_limit integer, seat_limit integer)
language sql
immutable
set search_path = ''
as $function$
  select
    case p_plan_tier when 'starter_free' then 20 when 'growth' then 500 else -1 end,
    case p_plan_tier when 'starter_free' then 100 when 'growth' then 5000 else -1 end,
    case p_plan_tier when 'starter_free' then 3 when 'growth' then 15 else -1 end;
$function$;

revoke all on function private.plan_limits(text) from public, anon, authenticated;
grant execute on function private.plan_limits(text) to authenticated, service_role;

create or replace function private.reserve_kyrqen_packet_slot_impl(
  p_organization_id uuid,
  p_reservation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_plan text;
  v_packet_limit integer;
  v_ocr_limit integer;
  v_seat_limit integer;
  v_month date := pg_catalog.date_trunc('month', pg_catalog.now())::date;
  v_usage public.organization_usage_monthly%rowtype;
  v_existing public.organization_usage_reservations%rowtype;
begin
  if p_organization_id is null or p_reservation_id is null then
    raise exception using errcode = '22023', message = 'Organization and reservation identifiers are required.';
  end if;
  if coalesce(auth.role(),'') <> 'service_role' and (
    v_actor is null or not private.is_org_member(
      p_organization_id,
      array['owner','admin','org_admin','ops','senior_operator','junior_clerk']::public.organization_role[]
    )
  ) then
    raise exception using errcode = '42501', message = 'Workspace upload permission is required.';
  end if;

  select o.plan_tier into v_plan
    from public.organizations o
   where o.id = p_organization_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Workspace not found.';
  end if;

  select l.packet_limit,l.ocr_page_limit,l.seat_limit
    into v_packet_limit,v_ocr_limit,v_seat_limit
    from private.plan_limits(v_plan) l;

  insert into public.organization_usage_monthly(organization_id,usage_month)
  values (p_organization_id,v_month)
  on conflict do nothing;

  select * into v_usage
    from public.organization_usage_monthly u
   where u.organization_id = p_organization_id and u.usage_month = v_month
   for update;

  select * into v_existing
    from public.organization_usage_reservations r
   where r.organization_id = p_organization_id and r.reservation_id = p_reservation_id;

  if found then
    return pg_catalog.jsonb_build_object(
      'allowed', v_existing.status in ('reserved','committed'),
      'duplicate', true,
      'status', v_existing.status,
      'packets_processed', v_usage.packets_processed,
      'packet_limit', v_packet_limit
    );
  end if;

  if v_packet_limit <> -1 and v_usage.packets_processed >= v_packet_limit then
    return pg_catalog.jsonb_build_object(
      'allowed', false,
      'reason', 'packet_quota_exceeded',
      'packets_processed', v_usage.packets_processed,
      'packet_limit', v_packet_limit,
      'plan_tier', v_plan
    );
  end if;

  update public.organization_usage_monthly
     set packets_processed = packets_processed + 1,
         active_seats = (select count(*)::integer from public.organization_members m where m.organization_id = p_organization_id),
         updated_at = pg_catalog.now()
   where organization_id = p_organization_id and usage_month = v_month
   returning * into v_usage;

  insert into public.organization_usage_reservations(
    organization_id,reservation_id,usage_month,status
  ) values (p_organization_id,p_reservation_id,v_month,'reserved');

  return pg_catalog.jsonb_build_object(
    'allowed', true,
    'duplicate', false,
    'packets_processed', v_usage.packets_processed,
    'packet_limit', v_packet_limit,
    'ocr_pages_used', v_usage.ocr_pages_used,
    'ocr_page_limit', v_ocr_limit,
    'active_seats', v_usage.active_seats,
    'seat_limit', v_seat_limit,
    'plan_tier', v_plan
  );
end;
$function$;

create or replace function private.reserve_kyrqen_ocr_pages_impl(
  p_organization_id uuid,
  p_reservation_id uuid,
  p_page_count integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_plan text;
  v_packet_limit integer;
  v_page_limit integer;
  v_seat_limit integer;
  v_month date := pg_catalog.date_trunc('month', pg_catalog.now())::date;
  v_reservation public.organization_usage_reservations%rowtype;
  v_usage public.organization_usage_monthly%rowtype;
begin
  if p_organization_id is null or p_reservation_id is null
     or p_page_count is null or p_page_count < 1 or p_page_count > 500 then
    raise exception using errcode = '22023', message = 'OCR page reservation is invalid.';
  end if;
  if coalesce(auth.role(),'') <> 'service_role' and (
    v_actor is null or not private.is_org_member(
      p_organization_id,
      array['owner','admin','org_admin','ops','senior_operator','junior_clerk']::public.organization_role[]
    )
  ) then
    raise exception using errcode = '42501', message = 'Workspace upload permission is required.';
  end if;

  select * into v_reservation
    from public.organization_usage_reservations r
   where r.organization_id = p_organization_id
     and r.reservation_id = p_reservation_id
   for update;

  if not found or v_reservation.status <> 'reserved' then
    raise exception using errcode = '55000', message = 'A live packet usage reservation is required.';
  end if;

  if v_reservation.ocr_pages > 0 then
    return pg_catalog.jsonb_build_object(
      'allowed', v_reservation.ocr_pages = p_page_count,
      'duplicate', true,
      'ocr_pages', v_reservation.ocr_pages
    );
  end if;

  select o.plan_tier into v_plan
    from public.organizations o where o.id = p_organization_id;
  select l.packet_limit,l.ocr_page_limit,l.seat_limit
    into v_packet_limit,v_page_limit,v_seat_limit
    from private.plan_limits(v_plan) l;

  select * into v_usage
    from public.organization_usage_monthly u
   where u.organization_id = p_organization_id
     and u.usage_month = v_reservation.usage_month
   for update;

  if v_page_limit <> -1 and v_usage.ocr_pages_used + p_page_count > v_page_limit then
    return pg_catalog.jsonb_build_object(
      'allowed', false,
      'reason', 'ocr_page_quota_exceeded',
      'ocr_pages_used', v_usage.ocr_pages_used,
      'requested_pages', p_page_count,
      'ocr_page_limit', v_page_limit,
      'plan_tier', v_plan
    );
  end if;

  update public.organization_usage_monthly
     set ocr_pages_used = ocr_pages_used + p_page_count,
         updated_at = pg_catalog.now()
   where organization_id = p_organization_id
     and usage_month = v_reservation.usage_month;

  update public.organization_usage_reservations
     set ocr_pages = p_page_count, updated_at = pg_catalog.now()
   where organization_id = p_organization_id
     and reservation_id = p_reservation_id;

  return pg_catalog.jsonb_build_object(
    'allowed', true,
    'ocr_pages', p_page_count,
    'ocr_pages_used', v_usage.ocr_pages_used + p_page_count,
    'ocr_page_limit', v_page_limit
  );
end;
$function$;

create or replace function private.finish_kyrqen_usage_reservation_impl(
  p_organization_id uuid,
  p_reservation_id uuid,
  p_commit boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_reservation public.organization_usage_reservations%rowtype;
begin
  if coalesce(auth.role(),'') <> 'service_role' and (
    auth.uid() is null or not private.is_org_member(
      p_organization_id,
      array['owner','admin','org_admin','ops','senior_operator','junior_clerk']::public.organization_role[]
    )
  ) then
    raise exception using errcode = '42501', message = 'Workspace upload permission is required.';
  end if;

  select * into v_reservation
    from public.organization_usage_reservations r
   where r.organization_id = p_organization_id
     and r.reservation_id = p_reservation_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Usage reservation not found.';
  end if;

  if v_reservation.status = 'committed' then
    return pg_catalog.jsonb_build_object('success', true, 'status', 'committed');
  end if;
  if v_reservation.status = 'released' then
    return pg_catalog.jsonb_build_object('success', true, 'status', 'released');
  end if;

  if p_commit then
    update public.organization_usage_reservations
       set status = 'committed', updated_at = pg_catalog.now()
     where organization_id = p_organization_id and reservation_id = p_reservation_id;
    return pg_catalog.jsonb_build_object('success', true, 'status', 'committed');
  end if;

  update public.organization_usage_monthly
     set packets_processed = greatest(packets_processed - 1, 0),
         ocr_pages_used = greatest(ocr_pages_used - v_reservation.ocr_pages, 0),
         updated_at = pg_catalog.now()
   where organization_id = p_organization_id
     and usage_month = v_reservation.usage_month;

  update public.organization_usage_reservations
     set status = 'released', updated_at = pg_catalog.now()
   where organization_id = p_organization_id and reservation_id = p_reservation_id;

  return pg_catalog.jsonb_build_object('success', true, 'status', 'released');
end;
$function$;

create or replace function private.enforce_kyrqen_seat_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_plan text;
  v_seat_limit integer;
  v_packet integer;
  v_pages integer;
  v_current_count integer;
begin
  select plan_tier into v_plan from public.organizations where id = new.organization_id;
  if not found then
    raise exception using errcode = '23503', message = 'Workspace not found.';
  end if;
  select l.packet_limit,l.ocr_page_limit,l.seat_limit
    into v_packet,v_pages,v_seat_limit
    from private.plan_limits(v_plan) l;
  if v_seat_limit = -1 then return new; end if;
  select count(*)::integer into v_current_count
    from public.organization_members m
   where m.organization_id = new.organization_id;
  if v_current_count >= v_seat_limit then
    raise exception using errcode = '23514', message = 'SEAT_QUOTA_EXCEEDED: upgrade the workspace plan or remove an unused member.';
  end if;
  return new;
end;
$function$;

create or replace function private.sync_kyrqen_active_seats()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_org uuid := coalesce(new.organization_id,old.organization_id);
  v_month date := pg_catalog.date_trunc('month',pg_catalog.now())::date;
begin
  insert into public.organization_usage_monthly(organization_id,usage_month)
  values (v_org,v_month)
  on conflict do nothing;

  update public.organization_usage_monthly
     set active_seats = (select count(*)::integer from public.organization_members m where m.organization_id = v_org),
         updated_at = pg_catalog.now()
   where organization_id = v_org and usage_month = v_month;
  return coalesce(new,old);
end;
$function$;

drop trigger if exists enforce_kyrqen_seat_limit on public.organization_members;
create trigger enforce_kyrqen_seat_limit
before insert on public.organization_members
for each row execute function private.enforce_kyrqen_seat_limit();

drop trigger if exists sync_kyrqen_active_seats_insert on public.organization_members;
create trigger sync_kyrqen_active_seats_insert
after insert on public.organization_members
for each row execute function private.sync_kyrqen_active_seats();

drop trigger if exists sync_kyrqen_active_seats_delete on public.organization_members;
create trigger sync_kyrqen_active_seats_delete
after delete on public.organization_members
for each row execute function private.sync_kyrqen_active_seats();

revoke all on function private.reserve_kyrqen_packet_slot_impl(uuid,uuid) from public,anon,authenticated;
grant execute on function private.reserve_kyrqen_packet_slot_impl(uuid,uuid) to authenticated,service_role;
revoke all on function private.reserve_kyrqen_ocr_pages_impl(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function private.reserve_kyrqen_ocr_pages_impl(uuid,uuid,integer) to authenticated,service_role;
revoke all on function private.finish_kyrqen_usage_reservation_impl(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function private.finish_kyrqen_usage_reservation_impl(uuid,uuid,boolean) to authenticated,service_role;
revoke all on function private.enforce_kyrqen_seat_limit() from public,anon,authenticated;
revoke all on function private.sync_kyrqen_active_seats() from public,anon,authenticated;

create or replace function public.reserve_kyrqen_packet_slot(p_organization_id uuid,p_reservation_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $function$ select private.reserve_kyrqen_packet_slot_impl(p_organization_id,p_reservation_id); $function$;

create or replace function public.reserve_kyrqen_ocr_pages(p_organization_id uuid,p_reservation_id uuid,p_page_count integer)
returns jsonb language sql security invoker set search_path = ''
as $function$ select private.reserve_kyrqen_ocr_pages_impl(p_organization_id,p_reservation_id,p_page_count); $function$;

create or replace function public.finish_kyrqen_usage_reservation(p_organization_id uuid,p_reservation_id uuid,p_commit boolean)
returns jsonb language sql security invoker set search_path = ''
as $function$ select private.finish_kyrqen_usage_reservation_impl(p_organization_id,p_reservation_id,p_commit); $function$;

revoke all on function public.reserve_kyrqen_packet_slot(uuid,uuid) from public,anon;
grant execute on function public.reserve_kyrqen_packet_slot(uuid,uuid) to authenticated,service_role;
revoke all on function public.reserve_kyrqen_ocr_pages(uuid,uuid,integer) from public,anon;
grant execute on function public.reserve_kyrqen_ocr_pages(uuid,uuid,integer) to authenticated,service_role;
revoke all on function public.finish_kyrqen_usage_reservation(uuid,uuid,boolean) from public,anon;
grant execute on function public.finish_kyrqen_usage_reservation(uuid,uuid,boolean) to authenticated,service_role;

comment on column public.organizations.plan_tier is 'Workspace service tier. Default starter_free; upgrades are controlled by verified billing events.';
comment on column public.organizations.retention_days is 'Raw PDF retention schedule in days. Compliance metadata is preserved after source purge.';

commit;