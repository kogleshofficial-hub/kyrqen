-- Timestamped Supabase CLI migration for V5 enterprise command-center support.
-- Apply in lexical timestamp order. The later Global Trade Operating System
-- foundation migration upgrades its reconciliation and access-control model.

-- Kyrqen enterprise command center schema.
-- Additive upgrade. Existing shipment, document, token hash, RLS and approval RPC
-- structures are retained. Entitlement limits and document approval checks are
-- enforced by database triggers inside the caller's transaction.

begin;

alter table public.organizations
  add column if not exists plan_tier text not null default 'starter',
  add column if not exists monthly_shipment_limit integer default 25,
  add column if not exists current_month_shipments integer not null default 0,
  add column if not exists plan_usage_month date not null default (date_trunc('month', now() at time zone 'UTC')::date);

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.organizations'::regclass
      and conname = 'organizations_plan_tier_check'
  ) then
    alter table public.organizations
      add constraint organizations_plan_tier_check
      check (plan_tier in ('starter', 'growth', 'pro'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.organizations'::regclass
      and conname = 'organizations_monthly_shipment_limit_check'
  ) then
    alter table public.organizations
      add constraint organizations_monthly_shipment_limit_check
      check (
        (plan_tier = 'starter' and monthly_shipment_limit = 25)
        or (plan_tier = 'growth' and monthly_shipment_limit = 500)
        or (plan_tier = 'pro' and monthly_shipment_limit is null)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.organizations'::regclass
      and conname = 'organizations_current_month_shipments_check'
  ) then
    alter table public.organizations
      add constraint organizations_current_month_shipments_check
      check (current_month_shipments >= 0);
  end if;
end;
$migration$;

alter table public.shipments
  add column if not exists demurrage_deadline timestamptz,
  add column if not exists public_tracking_token_hash char(64),
  add column if not exists public_tracking_enabled boolean not null default false;

comment on column public.organizations.plan_tier is
  'Workspace plan entitlement. Changes require a trusted administrative process.';
comment on column public.organizations.current_month_shipments is
  'Approved new shipment count for the UTC calendar month in plan_usage_month.';

update public.organizations as organization
   set current_month_shipments = (
         select pg_catalog.count(*)::integer
           from public.shipments as shipment
          where shipment.organization_id = organization.id
            and shipment.created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
       ),
       plan_usage_month = date_trunc('month', now() at time zone 'UTC')::date;
comment on column public.shipments.public_tracking_token_hash is
  'SHA-256 hash of a high-entropy public token. Raw public URL tokens are never stored.';

create index if not exists organizations_plan_tier_idx
  on public.organizations (plan_tier);
create index if not exists shipments_public_tracking_enabled_idx
  on public.shipments (id)
  where public_tracking_enabled is true;
create index if not exists shipments_demurrage_deadline_active_idx
  on public.shipments (demurrage_deadline)
  where demurrage_deadline is not null;

create or replace function private.prevent_org_plan_tampering()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if current_user not in ('postgres', 'service_role')
    and (select auth.uid()) is not null
    and (
      new.plan_tier is distinct from old.plan_tier
      or new.monthly_shipment_limit is distinct from old.monthly_shipment_limit
      or new.current_month_shipments is distinct from old.current_month_shipments
      or new.plan_usage_month is distinct from old.plan_usage_month
    ) then
    raise exception using
      errcode = '42501',
      message = 'Workspace plan entitlements can only be changed by a trusted administrative process.';
  end if;
  return new;
end;
$function$;

revoke all on function private.prevent_org_plan_tampering() from public, anon, authenticated;
drop trigger if exists organizations_prevent_plan_tampering on public.organizations;
create trigger organizations_prevent_plan_tampering
  before update on public.organizations
  for each row execute function private.prevent_org_plan_tampering();

create or replace function private.enforce_kyrqen_shipment_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_limit integer;
  v_used integer;
  v_usage_month date;
  v_month date := pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'UTC')::date;
begin
  select
    organization.monthly_shipment_limit,
    organization.current_month_shipments,
    organization.plan_usage_month
  into v_limit, v_used, v_usage_month
  from public.organizations as organization
  where organization.id = new.organization_id
  for update;

  if not found then
    raise exception using errcode = '23503', message = 'Shipment workspace does not exist.';
  end if;

  if v_usage_month is distinct from v_month then
    v_used := 0;
  else
    v_used := coalesce(v_used, 0);
  end if;

  if v_limit is not null and v_used >= v_limit then
    raise exception using
      errcode = '54000',
      message = 'The workspace monthly shipment limit has been reached. Review the workspace plan before creating another shipment.';
  end if;

  update public.organizations
     set current_month_shipments = v_used + 1,
         plan_usage_month = v_month
   where id = new.organization_id;

  return new;
end;
$function$;

revoke all on function private.enforce_kyrqen_shipment_quota() from public, anon, authenticated;
drop trigger if exists shipments_enforce_kyrqen_monthly_quota on public.shipments;
create trigger shipments_enforce_kyrqen_monthly_quota
  before insert on public.shipments
  for each row execute function private.enforce_kyrqen_shipment_quota();

create table if not exists public.reconciliation_findings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  finding_code text not null check (length(finding_code) between 1 and 100),
  field_key text not null check (length(field_key) between 1 and 100),
  severity text not null check (severity in ('critical_review', 'warning', 'advisory')),
  status text not null default 'open'
    check (status in ('open', 'resolved', 'accepted', 'false_positive')),
  title text not null check (length(title) between 1 and 200),
  description text not null check (length(description) between 1 and 2000),
  expected_value jsonb,
  observed_value jsonb,
  source_document_ids uuid[] not null default array[]::uuid[],
  created_by uuid references auth.users(id) on delete set null,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reconciliation_findings_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade,
  constraint reconciliation_findings_org_shipment_code_field_key
    unique (organization_id, shipment_id, finding_code, field_key),
  constraint reconciliation_findings_source_docs_check
    check (cardinality(source_document_ids) <= 100)
);

create index if not exists reconciliation_findings_org_status_idx
  on public.reconciliation_findings (organization_id, status, created_at desc);
create index if not exists reconciliation_findings_shipment_idx
  on public.reconciliation_findings (organization_id, shipment_id, created_at desc);

alter table public.reconciliation_findings enable row level security;
revoke all on table public.reconciliation_findings from public, anon;
grant select, insert, update on public.reconciliation_findings to authenticated;

create or replace function private.set_reconciliation_finding_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$function$;

revoke all on function private.set_reconciliation_finding_updated_at() from public, anon, authenticated;
drop trigger if exists reconciliation_findings_set_updated_at on public.reconciliation_findings;
create trigger reconciliation_findings_set_updated_at
  before update on public.reconciliation_findings
  for each row execute function private.set_reconciliation_finding_updated_at();

drop policy if exists reconciliation_findings_select on public.reconciliation_findings;
create policy reconciliation_findings_select
  on public.reconciliation_findings
  for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists reconciliation_findings_insert on public.reconciliation_findings;
create policy reconciliation_findings_insert
  on public.reconciliation_findings
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(
      organization_id,
      array['owner', 'admin', 'ops']::public.organization_role[]
    )
  );

drop policy if exists reconciliation_findings_update on public.reconciliation_findings;
create policy reconciliation_findings_update
  on public.reconciliation_findings
  for update to authenticated
  using (
    private.is_org_member(
      organization_id,
      array['owner', 'admin', 'ops']::public.organization_role[]
    )
  )
  with check (
    private.is_org_member(
      organization_id,
      array['owner', 'admin', 'ops']::public.organization_role[]
    )
  );

create or replace function private.enforce_reconciliation_source_document_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_document_id uuid;
begin
  foreach v_document_id in array coalesce(new.source_document_ids, array[]::uuid[]) loop
    if not exists (
      select 1
        from public.documents as document
       where document.id = v_document_id
         and document.organization_id = new.organization_id
    ) then
      raise exception using
        errcode = '23503',
        message = 'Every reconciliation source document must belong to the same workspace as the finding.';
    end if;
  end loop;
  return new;
end;
$function$;

revoke all on function private.enforce_reconciliation_source_document_scope() from public, anon, authenticated;
drop trigger if exists reconciliation_findings_enforce_document_scope on public.reconciliation_findings;
create trigger reconciliation_findings_enforce_document_scope
  before insert or update of organization_id, source_document_ids on public.reconciliation_findings
  for each row execute function private.enforce_reconciliation_source_document_scope();

create or replace function public.kyrqen_dashboard_free_time_alert_count(
  p_organization_ids uuid[]
)
returns integer
language sql
stable
security invoker
set search_path = ''
as $function$
  select pg_catalog.count(*)::integer
    from public.shipments as shipment
   where shipment.organization_id = any(coalesce(p_organization_ids, array[]::uuid[]))
     and private.is_org_member(shipment.organization_id)
     and shipment.status in ('in_transit', 'arrived')
     and shipment.demurrage_deadline >= pg_catalog.now()
     and shipment.demurrage_deadline <= pg_catalog.now() + interval '48 hours';
$function$;

revoke all on function public.kyrqen_dashboard_free_time_alert_count(uuid[]) from public, anon;
grant execute on function public.kyrqen_dashboard_free_time_alert_count(uuid[]) to authenticated;

create or replace function private.enforce_kyrqen_document_approval_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_data jsonb;
  v_reference text;
  v_container text;
  v_unit text;
  v_package_count numeric;
  v_gross_weight numeric;
  v_net_weight numeric;
  v_gross_kg numeric;
  v_net_kg numeric;
begin
  if old.extraction_review_status is distinct from 'pending'
     or new.extraction_review_status is distinct from 'approved' then
    return new;
  end if;

  if (select auth.uid()) is null
    or not private.is_org_member(
      new.organization_id,
      array['owner', 'admin', 'ops']::public.organization_role[]
    )
    or new.shipment_id is null
    or new.approved_at is null
    or new.approved_by is distinct from (select auth.uid()) then
    raise exception using errcode = '42501', message = 'Only an authorized operator can approve and link a document to a shipment.';
  end if;

  if pg_catalog.jsonb_typeof(new.extracted_data) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'The document has no structured fields to approve.';
  end if;

  v_data := new.extracted_data;
  v_reference := coalesce(
    nullif(pg_catalog.btrim(v_data ->> 'primary_reference_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'house_bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'air_waybill_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'invoice_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'booking_reference'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'shipment_reference'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'tracking_number'), '')
  );

  if v_reference is null then
    raise exception using errcode = '55000', message = 'A primary document reference is required before approval.';
  end if;

  if new.document_type in ('bill_of_lading', 'air_waybill') and (
    nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'origin_port'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'destination_port'), '') is null
  ) then
    raise exception using errcode = '55000', message = 'Bill of Lading or Air Waybill party and route fields are incomplete.';
  elsif new.document_type in ('consignment_note', 'delivery_order') and (
    nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'origin_port'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'destination_port'), '') is null
  ) then
    raise exception using errcode = '55000', message = 'Consignment Note or Delivery Order party and route fields are incomplete.';
  elsif new.document_type = 'commercial_invoice' and (
    nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.jsonb_typeof(v_data -> 'declared_value') is distinct from 'number'
    or (v_data ->> 'declared_value')::numeric < 0
    or coalesce(v_data ->> 'declared_currency', '') !~ '^[A-Z]{3}$'
  ) then
    raise exception using errcode = '55000', message = 'Commercial Invoice party, amount or currency fields are incomplete.';
  elsif new.document_type = 'packing_list' and (
    pg_catalog.jsonb_typeof(v_data -> 'package_count') is distinct from 'number'
    or (v_data ->> 'package_count')::numeric < 0
    or pg_catalog.trunc((v_data ->> 'package_count')::numeric) <> (v_data ->> 'package_count')::numeric
    or pg_catalog.jsonb_typeof(v_data -> 'gross_weight') is distinct from 'number'
    or (v_data ->> 'gross_weight')::numeric <= 0
    or coalesce(v_data ->> 'weight_unit', '') not in ('kg', 'lb', 'mt', 'ton')
  ) then
    raise exception using errcode = '55000', message = 'Packing List package and weight fields are incomplete.';
  elsif new.document_type = 'customs_declaration' and (
    nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.jsonb_typeof(v_data -> 'hs_codes') is distinct from 'array'
    or case
      when pg_catalog.jsonb_typeof(v_data -> 'hs_codes') = 'array'
        then pg_catalog.jsonb_array_length(v_data -> 'hs_codes') = 0
      else true
    end
  ) then
    raise exception using errcode = '55000', message = 'Customs Declaration party or HS code fields are incomplete.';
  elsif new.document_type not in (
    'bill_of_lading', 'commercial_invoice', 'packing_list',
    'customs_declaration', 'consignment_note', 'delivery_order', 'air_waybill'
  ) then
    raise exception using errcode = '55000', message = 'Select a supported logistics document type before approval.';
  end if;

  if new.document_type in ('consignment_note', 'delivery_order') then
    v_package_count := case
      when pg_catalog.jsonb_typeof(v_data -> 'package_count') = 'number'
        then (v_data ->> 'package_count')::numeric
      else null
    end;
    v_gross_weight := case
      when pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number'
        then (v_data ->> 'gross_weight')::numeric
      else null
    end;
    v_unit := pg_catalog.lower(coalesce(v_data ->> 'weight_unit', ''));
    if not (
      (v_package_count is not null and v_package_count >= 0 and pg_catalog.trunc(v_package_count) = v_package_count)
      or
      (v_gross_weight is not null and v_gross_weight > 0 and v_unit in ('kg', 'lb', 'mt', 'ton'))
    ) then
      raise exception using errcode = '55000', message = 'Consignment Note or Delivery Order needs a package count or a positive gross weight with unit.';
    end if;
  end if;

  if pg_catalog.jsonb_typeof(v_data -> 'container_numbers') = 'array'
     and (
       new.document_type = 'bill_of_lading'
       or (
         coalesce(v_data ->> 'transport_mode', '') = 'sea'
         and new.document_type in ('packing_list', 'delivery_order', 'customs_declaration')
       )
     ) then
    for v_container in
      select pg_catalog.jsonb_array_elements_text(v_data -> 'container_numbers')
    loop
      if v_container is null or not private.kyrqen_iso6346_valid(v_container) then
        raise exception using errcode = '55000', message = 'A sea-container identifier failed ISO 6346 check-digit validation.';
      end if;
    end loop;
  end if;

  v_gross_weight := case
    when pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number'
      then (v_data ->> 'gross_weight')::numeric
    else null
  end;
  v_net_weight := case
    when pg_catalog.jsonb_typeof(v_data -> 'net_weight') = 'number'
      then (v_data ->> 'net_weight')::numeric
    else null
  end;

  v_gross_kg := case
    when pg_catalog.jsonb_typeof(v_data -> 'gross_weight_kg') = 'number'
      then (v_data ->> 'gross_weight_kg')::numeric
    else null
  end;
  v_net_kg := case
    when pg_catalog.jsonb_typeof(v_data -> 'net_weight_kg') = 'number'
      then (v_data ->> 'net_weight_kg')::numeric
    else null
  end;

  if v_gross_kg is not null and v_net_kg is not null and v_net_kg > v_gross_kg then
    raise exception using errcode = '55000', message = 'Net weight exceeds gross weight and must be reviewed.';
  elsif v_gross_kg is null and v_net_kg is null
    and v_gross_weight is not null and v_net_weight is not null
    and coalesce(v_data ->> 'weight_unit', '') = coalesce(v_data ->> 'net_weight_unit', v_data ->> 'weight_unit')
    and v_net_weight > v_gross_weight then
    raise exception using errcode = '55000', message = 'Net weight exceeds gross weight and must be reviewed.';
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_kyrqen_document_approval_integrity() from public, anon, authenticated;
drop trigger if exists documents_enforce_kyrqen_approval_integrity on public.documents;
create trigger documents_enforce_kyrqen_approval_integrity
  before update of extraction_review_status, extracted_data, document_type on public.documents
  for each row execute function private.enforce_kyrqen_document_approval_integrity();

commit;
