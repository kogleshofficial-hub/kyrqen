-- Kyrqen organization billing and packet quota projection.
-- Additive only: existing organizations, Stripe identifiers, monthly usage
-- counters and reservation RPCs remain the operational sources of truth.
-- Billing writes are service-role only; authenticated organization members
-- may read their own subscription/usage summary.

begin;

create table if not exists public.organization_subscriptions (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  plan_tier text not null default 'starter'
    check (plan_tier in ('starter', 'operations', 'brokerage_pro', 'enterprise_corridor')),
  billing_status text not null default 'beta'
    check (billing_status in ('beta', 'active', 'trialing', 'past_due', 'canceled', 'unpaid')),
  monthly_packet_limit integer not null default 25
    check (monthly_packet_limit >= 0),
  packets_used_current_period integer not null default 0
    check (packets_used_current_period >= 0),
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_start date not null default pg_catalog.date_trunc('month', pg_catalog.now())::date,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.organization_subscriptions is
  'Billing entitlement projection per organization. Client roles have read-only access; Stripe and quota mutations are server/service-role only.';
comment on column public.organization_subscriptions.packets_used_current_period is
  'Projection of organization_usage_monthly.packets_processed for current_period_start; do not increment directly from a client.';
comment on column public.organization_subscriptions.monthly_packet_limit is
  'Entitlement limit copied from the verified billing plan. Enforcement must occur in server-side packet reservation before processing.';

create index if not exists organization_subscriptions_stripe_customer_idx
  on public.organization_subscriptions (stripe_customer_id)
  where stripe_customer_id is not null;
create index if not exists organization_subscriptions_stripe_subscription_idx
  on public.organization_subscriptions (stripe_subscription_id)
  where stripe_subscription_id is not null;

alter table public.organization_subscriptions enable row level security;

drop policy if exists organization_subscriptions_member_read
  on public.organization_subscriptions;
create policy organization_subscriptions_member_read
  on public.organization_subscriptions
  for select to authenticated
  using (private.is_org_member(org_id));

revoke all on public.organization_subscriptions from public, anon, authenticated;
grant select on public.organization_subscriptions to authenticated;
grant select, insert, update, delete on public.organization_subscriptions to service_role;

-- Seed new organizations as Starter/Beta without changing the existing
-- organization creation flow or its owner-membership trigger.
create or replace function private.seed_kyrqen_organization_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.organization_subscriptions (
    org_id, plan_tier, billing_status, monthly_packet_limit,
    packets_used_current_period, current_period_start
  ) values (
    new.id, 'starter', 'beta', 25, 0, pg_catalog.date_trunc('month', pg_catalog.now())::date
  )
  on conflict (org_id) do nothing;
  return new;
end;
$function$;

revoke all on function private.seed_kyrqen_organization_subscription() from public, anon, authenticated;
drop trigger if exists organizations_seed_billing_subscription on public.organizations;
create trigger organizations_seed_billing_subscription
  after insert on public.organizations
  for each row execute function private.seed_kyrqen_organization_subscription();

-- Keep the projection synchronized with the existing monthly metering table.
-- Current packet reservation/commit RPCs already mutate that table; this
-- trigger does not change their return values or quota behavior.
create or replace function private.sync_kyrqen_subscription_packet_usage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.usage_month = pg_catalog.date_trunc('month', pg_catalog.now())::date then
    insert into public.organization_subscriptions (
      org_id, plan_tier, billing_status, monthly_packet_limit,
      packets_used_current_period, current_period_start
    ) values (
      new.organization_id, 'starter', 'beta', 25,
      new.packets_processed, new.usage_month
    )
    on conflict (org_id) do update
      set packets_used_current_period = excluded.packets_used_current_period,
          current_period_start = excluded.current_period_start,
          updated_at = pg_catalog.now();
  end if;
  return new;
end;
$function$;

revoke all on function private.sync_kyrqen_subscription_packet_usage() from public, anon, authenticated;
drop trigger if exists organization_usage_monthly_sync_subscription
  on public.organization_usage_monthly;
create trigger organization_usage_monthly_sync_subscription
  after insert or update of packets_processed, usage_month
  on public.organization_usage_monthly
  for each row execute function private.sync_kyrqen_subscription_packet_usage();

-- Backfill existing organizations from their legacy billing columns and the
-- already-existing monthly packet counter. Map legacy plan names explicitly.
insert into public.organization_subscriptions (
  org_id, plan_tier, billing_status, monthly_packet_limit,
  packets_used_current_period, stripe_customer_id, stripe_subscription_id,
  current_period_start, current_period_end
)
select
  o.id,
  case o.plan_tier
    when 'growth' then 'operations'
    when 'enterprise' then 'enterprise_corridor'
    else 'starter'
  end,
  case
    when o.billing_status = 'free' then 'beta'
    when o.billing_status in ('active', 'trialing', 'past_due', 'canceled', 'unpaid')
      then o.billing_status
    else 'beta'
  end,
  case o.plan_tier
    when 'growth' then 500
    when 'enterprise' then 2147483647
    else 25
  end,
  coalesce(u.packets_processed, 0),
  o.stripe_customer_id,
  o.stripe_subscription_id,
  pg_catalog.date_trunc('month', pg_catalog.now())::date,
  o.billing_period_end
from public.organizations o
left join public.organization_usage_monthly u
  on u.organization_id = o.id
 and u.usage_month = pg_catalog.date_trunc('month', pg_catalog.now())::date
on conflict (org_id) do nothing;

-- Preserve compatibility with existing server-side billing code that still
-- updates legacy columns on organizations. New billing code should write the
-- subscription projection as the canonical entitlement record.
create or replace function private.sync_kyrqen_legacy_billing_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.organization_subscriptions (
    org_id, plan_tier, billing_status, monthly_packet_limit,
    stripe_customer_id, stripe_subscription_id, current_period_end
  ) values (
    new.id,
    case new.plan_tier
      when 'growth' then 'operations'
      when 'enterprise' then 'enterprise_corridor'
      else 'starter'
    end,
    case
      when new.billing_status = 'free' then 'beta'
      when new.billing_status in ('active', 'trialing', 'past_due', 'canceled', 'unpaid')
        then new.billing_status
      else 'beta'
    end,
    case new.plan_tier when 'growth' then 500 when 'enterprise' then 2147483647 else 25 end,
    new.stripe_customer_id,
    new.stripe_subscription_id,
    new.billing_period_end
  )
  on conflict (org_id) do update
    set plan_tier = excluded.plan_tier,
        billing_status = excluded.billing_status,
        monthly_packet_limit = excluded.monthly_packet_limit,
        stripe_customer_id = excluded.stripe_customer_id,
        stripe_subscription_id = excluded.stripe_subscription_id,
        current_period_end = excluded.current_period_end,
        updated_at = pg_catalog.now();
  return new;
end;
$function$;

revoke all on function private.sync_kyrqen_legacy_billing_columns() from public, anon, authenticated;
drop trigger if exists organizations_sync_legacy_billing_columns
  on public.organizations;
create trigger organizations_sync_legacy_billing_columns
  after update of plan_tier, billing_status, stripe_customer_id,
    stripe_subscription_id, billing_period_end
  on public.organizations
  for each row execute function private.sync_kyrqen_legacy_billing_columns();


-- Switch the existing packet reservation gate to the new organization
-- subscription entitlement, while preserving its transactional reservation,
-- OCR-page metering, idempotency and role-validation behavior.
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
  v_legacy_plan text;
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

  select o.plan_tier into v_legacy_plan
    from public.organizations o
   where o.id = p_organization_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Workspace not found.';
  end if;

  select s.plan_tier, s.monthly_packet_limit
    into v_plan, v_packet_limit
    from public.organization_subscriptions s
   where s.org_id = p_organization_id
   for update;

  if not found then
    select l.packet_limit into v_packet_limit
      from private.plan_limits(v_legacy_plan) l;
    v_plan := v_legacy_plan;
  end if;

  select l.ocr_page_limit into v_ocr_limit
    from private.plan_limits(v_legacy_plan) l;

  v_seat_limit := case v_plan
    when 'starter' then 2
    when 'operations' then 10
    when 'brokerage_pro' then -1
    when 'enterprise_corridor' then -1
    else (select l.seat_limit from private.plan_limits(v_legacy_plan) l)
  end;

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
      'packet_limit', v_packet_limit,
      'plan_tier', v_legacy_plan,
      'billing_plan_tier', v_plan
    );
  end if;

  if v_packet_limit <> -1 and v_usage.packets_processed >= v_packet_limit then
    return pg_catalog.jsonb_build_object(
      'allowed', false,
      'reason', 'packet_quota_exceeded',
      'packets_processed', v_usage.packets_processed,
      'packet_limit', v_packet_limit,
      'plan_tier', v_legacy_plan,
      'billing_plan_tier', v_plan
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
    'plan_tier', v_legacy_plan,
    'billing_plan_tier', v_plan
  );
end;
$function$;

-- Enforce the new tier member caps at the existing membership trigger.
-- Legacy organizations without a subscription row keep their old plan limit.
create or replace function private.enforce_kyrqen_seat_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_plan text;
  v_legacy_plan text;
  v_seat_limit integer;
  v_current_count integer;
begin
  select s.plan_tier into v_plan
    from public.organization_subscriptions s
   where s.org_id = new.organization_id;

  if not found then
    select o.plan_tier into v_legacy_plan
      from public.organizations o
     where o.id = new.organization_id;
    if not found then
      raise exception using errcode = '23503', message = 'Workspace not found.';
    end if;
    select l.seat_limit into v_seat_limit
      from private.plan_limits(v_legacy_plan) l;
  else
    v_seat_limit := case v_plan
      when 'starter' then 2
      when 'operations' then 10
      when 'brokerage_pro' then -1
      when 'enterprise_corridor' then -1
      else 3
    end;
  end if;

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

revoke all on function private.reserve_kyrqen_packet_slot_impl(uuid, uuid) from public, anon, authenticated;
grant execute on function private.reserve_kyrqen_packet_slot_impl(uuid, uuid) to authenticated, service_role;
revoke all on function private.enforce_kyrqen_seat_limit() from public, anon, authenticated;


-- Align OCR-page caps with the same subscription tier used by packet/seat
-- enforcement. Starter retains the current 100-page cap; Operations uses
-- the existing Growth-equivalent 5,000-page allowance; Brokerage Pro and
-- Enterprise have no OCR-page cap. Organizations without a projection
-- continue to fall back to their existing plan_limits mapping.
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
  v_legacy_plan text;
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

  select o.plan_tier into v_legacy_plan
    from public.organizations o
   where o.id = p_organization_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Workspace not found.';
  end if;

  select s.plan_tier into v_plan
    from public.organization_subscriptions s
   where s.org_id = p_organization_id;

  if not found then
    select l.packet_limit,l.ocr_page_limit,l.seat_limit
      into v_packet_limit,v_page_limit,v_seat_limit
      from private.plan_limits(v_legacy_plan) l;
  else
    v_page_limit := case v_plan
      when 'starter' then 100
      when 'operations' then 5000
      when 'brokerage_pro' then -1
      when 'enterprise_corridor' then -1
      else (select l.ocr_page_limit from private.plan_limits(v_legacy_plan) l)
    end;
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
      'plan_tier', v_legacy_plan,
      'billing_plan_tier', coalesce(v_plan, v_legacy_plan)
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
    'ocr_page_limit', v_page_limit,
    'billing_plan_tier', coalesce(v_plan, v_legacy_plan)
  );
end;
$function$;

revoke all on function private.reserve_kyrqen_ocr_pages_impl(uuid, uuid, integer) from public, anon;
grant execute on function private.reserve_kyrqen_ocr_pages_impl(uuid, uuid, integer) to authenticated, service_role;


-- Lock the subscription projection before decrementing the monthly packet
-- counter so release/rollback operations use the same subscription -> usage
-- lock order as packet reservations and cannot deadlock the sync trigger.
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

  perform 1
    from public.organization_subscriptions s
   where s.org_id = p_organization_id
   for update;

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

commit;
