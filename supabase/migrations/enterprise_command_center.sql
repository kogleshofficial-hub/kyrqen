-- Kyrqen enterprise command center schema and approval boundary updates.
-- Additive migration. It preserves tenant RLS, document fingerprints, the hashed
-- public-tracking token model and the transactional human approval RPC.

begin;

alter table public.organizations
  add column if not exists plan_tier text not null default 'starter',
  add column if not exists monthly_shipment_limit integer default 25,
  add column if not exists current_month_shipments integer not null default 0,
  add column if not exists plan_usage_month date not null default (date_trunc('month', now())::date);

do $$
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
end
$$;

alter table public.shipments
  add column if not exists demurrage_deadline timestamptz,
  add column if not exists public_tracking_token_hash char(64),
  add column if not exists public_tracking_enabled boolean not null default false;

comment on column public.shipments.public_tracking_token_hash is
  'SHA-256 hash of a high-entropy public token. Never store the raw URL token on this row.';
comment on column public.organizations.plan_tier is
  'Workspace plan entitlement. Changes require a trusted server-side administrative path.';
comment on column public.organizations.current_month_shipments is
  'Shipment usage counter for the calendar month in plan_usage_month.';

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
    raise exception using errcode = '42501',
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
grant select, insert, update on public.reconciliation_findings to authenticated;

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

create or replace function public.review_kyrqen_document(
  p_document_id uuid,
  p_decision text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_document public.documents%rowtype;
  v_data jsonb;
  v_tracking text;
  v_reference text;
  v_container_numbers text[] := array[]::text[];
  v_hs_codes text[] := array[]::text[];
  v_container text;
  v_match_count integer := 0;
  v_shipment_id uuid;
  v_monthly_shipment_limit integer;
  v_current_month_shipments integer;
  v_plan_usage_month date;
  v_current_month date := pg_catalog.date_trunc('month', pg_catalog.now())::date;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception using errcode = '22023', message = 'Unsupported review decision.';
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not private.is_org_member(
    v_document.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to review this document.';
  end if;

  if v_document.extraction_review_status <> 'pending' then
    raise exception using errcode = '55000', message = 'This document has already been reviewed.';
  end if;

  if p_decision = 'reject' then
    if v_document.shipment_id is not null then
      raise exception using errcode = '55000', message = 'This document is already linked to a shipment and cannot be rejected by the pending-review action.';
    end if;

    update public.documents
       set extraction_review_status = 'rejected'
     where id = v_document.id
       and organization_id = v_document.organization_id;

    insert into public.audit_logs (
      organization_id, actor_id, action, entity_type, entity_id, metadata
    ) values (
      v_document.organization_id,
      (select auth.uid()),
      'document.review_rejected',
      'document',
      v_document.id,
      pg_catalog.jsonb_build_object('decision', 'reject')
    );

    return pg_catalog.jsonb_build_object(
      'decision', 'rejected',
      'document_id', v_document.id,
      'shipment_id', null
    );
  end if;

  if v_document.processing_status <> 'processed' then
    raise exception using errcode = '55000', message = 'This extraction is incomplete and cannot yet create a shipment.';
  end if;

  if pg_catalog.cardinality(coalesce(v_document.missing_fields, array[]::text[])) > 0 then
    raise exception using errcode = '55000', message = 'Required fields or validation checks remain unresolved.';
  end if;

  if pg_catalog.jsonb_typeof(v_document.extracted_data) <> 'object' then
    raise exception using errcode = '22023', message = 'The document has no valid structured extraction to approve.';
  end if;

  v_data := v_document.extracted_data;
  v_tracking := nullif(pg_catalog.btrim(v_data ->> 'tracking_number'), '');
  v_reference := coalesce(
    nullif(pg_catalog.btrim(v_data ->> 'bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'house_bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'booking_reference'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'shipment_reference'), ''),
    v_tracking
  );

  if pg_catalog.jsonb_typeof(v_data -> 'container_numbers') = 'array' then
    select coalesce(pg_catalog.array_agg(item), array[]::text[])
      into v_container_numbers
      from pg_catalog.jsonb_array_elements_text(v_data -> 'container_numbers') as entry(item);
  end if;

  if pg_catalog.jsonb_typeof(v_data -> 'hs_codes') = 'array' then
    select coalesce(pg_catalog.array_agg(item), array[]::text[])
      into v_hs_codes
      from pg_catalog.jsonb_array_elements_text(v_data -> 'hs_codes') as entry(item);
  end if;

  -- Re-check the document-specific minimum fields at the database boundary.
  if v_reference is null and pg_catalog.cardinality(v_container_numbers) = 0 then
    raise exception using errcode = '55000', message = 'A shipment reference or valid container identifier is required before approval.';
  end if;

  if v_document.document_type = 'bill_of_lading' and (
    v_reference is null
    or nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'origin_port'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'destination_port'), '') is null
  ) then
    raise exception using errcode = '55000', message = 'Bill of Lading required fields are incomplete.';
  elsif v_document.document_type = 'commercial_invoice' and (
    nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.jsonb_typeof(v_data -> 'declared_value') <> 'number'
    or (v_data ->> 'declared_value')::numeric < 0
    or coalesce(v_data ->> 'declared_currency', '') !~ '^[A-Z]{3}$'
  ) then
    raise exception using errcode = '55000', message = 'Commercial Invoice required fields are incomplete.';
  elsif v_document.document_type = 'packing_list' and (
    pg_catalog.jsonb_typeof(v_data -> 'package_count') <> 'number'
    or (v_data ->> 'package_count')::numeric < 0
    or pg_catalog.trunc((v_data ->> 'package_count')::numeric) <> (v_data ->> 'package_count')::numeric
    or pg_catalog.jsonb_typeof(v_data -> 'gross_weight') <> 'number'
    or (v_data ->> 'gross_weight')::numeric <= 0
    or coalesce(v_data ->> 'weight_unit', '') not in ('kg', 'lb', 'mt', 'ton')
  ) then
    raise exception using errcode = '55000', message = 'Packing List required fields are incomplete.';
  elsif v_document.document_type = 'customs_declaration' and (
    v_reference is null
    or nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.cardinality(v_hs_codes) = 0
  ) then
    raise exception using errcode = '55000', message = 'Customs Declaration required fields are incomplete.';
  elsif v_document.document_type in ('consignment_note', 'delivery_order') and (
    v_reference is null
    or nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'origin_port'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'destination_port'), '') is null
    or not (
      (pg_catalog.jsonb_typeof(v_data -> 'package_count') = 'number'
       and (v_data ->> 'package_count')::numeric >= 0
       and pg_catalog.trunc((v_data ->> 'package_count')::numeric) = (v_data ->> 'package_count')::numeric)
      or
      (pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number'
       and (v_data ->> 'gross_weight')::numeric > 0
       and coalesce(v_data ->> 'weight_unit', '') in ('kg', 'lb', 'mt', 'ton'))
    )
  ) then
    raise exception using errcode = '55000', message = 'Consignment Note or Delivery Order required fields are incomplete.';
  elsif v_document.document_type = 'air_waybill' and (
    v_reference is null
    or nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'origin_port'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'destination_port'), '') is null
  ) then
    raise exception using errcode = '55000', message = 'Air Waybill required fields are incomplete.';
  elsif v_document.document_type not in ('bill_of_lading', 'commercial_invoice', 'packing_list', 'customs_declaration', 'consignment_note', 'delivery_order', 'air_waybill')
    and v_reference is null then
    raise exception using errcode = '55000', message = 'A shipment reference is required before approval.';
  end if;

  if pg_catalog.jsonb_typeof(v_data -> 'container_numbers') not in ('array', 'null') then
    raise exception using errcode = '22023', message = 'Container numbers must be an array.';
  end if;

  if v_document.document_type = 'bill_of_lading'
     or (
       coalesce(v_data ->> 'transport_mode', '') = 'sea'
       and v_document.document_type in ('packing_list', 'delivery_order', 'customs_declaration')
     ) then
    foreach v_container in array v_container_numbers loop
      if not private.kyrqen_iso6346_valid(v_container) then
        raise exception using errcode = '55000', message = 'A sea-container identifier failed ISO 6346 check-digit validation.';
      end if;
    end loop;
  end if;

  if pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number'
    and pg_catalog.jsonb_typeof(v_data -> 'net_weight') = 'number'
    and (v_data ->> 'net_weight')::numeric > (v_data ->> 'gross_weight')::numeric then
    raise exception using errcode = '55000', message = 'Net weight exceeds gross weight and must be reviewed.';
  end if;

  -- Serialize shipment matching/creation for this organization.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_document.organization_id::text, 0)
  );

  select pg_catalog.count(*)
    into v_match_count
    from public.shipments as s
   where s.organization_id = v_document.organization_id
     and (
       (v_document.shipment_id is not null and s.id = v_document.shipment_id)
       or (v_tracking is not null and s.tracking_number = v_tracking)
       or (v_reference is not null and s.reference = v_reference)
       or (pg_catalog.cardinality(v_container_numbers) > 0 and s.container_numbers && v_container_numbers)
     );

  if v_match_count > 1 then
    raise exception using errcode = '55000', message = 'Extracted identifiers match multiple shipment records; manual reconciliation is required.';
  elsif v_match_count = 1 then
    select s.id
      into v_shipment_id
      from public.shipments as s
     where s.organization_id = v_document.organization_id
       and (
         (v_document.shipment_id is not null and s.id = v_document.shipment_id)
         or (v_tracking is not null and s.tracking_number = v_tracking)
         or (v_reference is not null and s.reference = v_reference)
         or (pg_catalog.cardinality(v_container_numbers) > 0 and s.container_numbers && v_container_numbers)
       )
     limit 1;
  else
    select o.monthly_shipment_limit, o.current_month_shipments, o.plan_usage_month
      into v_monthly_shipment_limit, v_current_month_shipments, v_plan_usage_month
      from public.organizations as o
     where o.id = v_document.organization_id
     for update;

    if not found then
      raise exception using errcode = 'P0002', message = 'Workspace not found for shipment approval.';
    end if;

    if v_plan_usage_month < v_current_month then
      v_current_month_shipments := 0;
    end if;

    if v_monthly_shipment_limit is not null
       and v_current_month_shipments >= v_monthly_shipment_limit then
      raise exception using errcode = '54000',
        message = 'The workspace monthly shipment limit has been reached. Review the workspace plan before approving another new shipment.';
    end if;

    update public.organizations
       set current_month_shipments = v_current_month_shipments + 1,
           plan_usage_month = v_current_month
     where id = v_document.organization_id;

    insert into public.shipments (
      organization_id, reference, tracking_number, carrier, vessel_or_flight_number,
      shipper, consignee, origin_port, destination_port, container_numbers, gross_weight,
      weight_unit, incoterms, cargo_description, status, created_by, updated_by,
      bill_of_lading_number, house_bill_of_lading_number, booking_reference, scac,
      notify_party, origin_unlocode, destination_unlocode, net_weight, net_weight_unit,
      package_count, package_unit, measurement_cbm, freight_payment_terms,
      declared_value, declared_currency, hs_codes
    ) values (
      v_document.organization_id,
      v_reference,
      v_tracking,
      nullif(pg_catalog.btrim(v_data ->> 'carrier'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'vessel_or_flight_number'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'shipper'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'consignee'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'origin_port'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'destination_port'), ''),
      v_container_numbers,
      case when pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number' then (v_data ->> 'gross_weight')::numeric else null end,
      nullif(v_data ->> 'weight_unit', ''),
      nullif(v_data ->> 'incoterms', ''),
      nullif(pg_catalog.btrim(v_data ->> 'cargo_description'), ''),
      'document_received',
      (select auth.uid()),
      (select auth.uid()),
      nullif(v_data ->> 'bill_of_lading_number', ''),
      nullif(v_data ->> 'house_bill_of_lading_number', ''),
      nullif(v_data ->> 'booking_reference', ''),
      nullif(v_data ->> 'scac', ''),
      nullif(pg_catalog.btrim(v_data ->> 'notify_party'), ''),
      nullif(v_data ->> 'origin_unlocode', ''),
      nullif(v_data ->> 'destination_unlocode', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'net_weight') = 'number' then (v_data ->> 'net_weight')::numeric else null end,
      nullif(v_data ->> 'net_weight_unit', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'package_count') = 'number' then (v_data ->> 'package_count')::numeric::integer else null end,
      nullif(v_data ->> 'package_unit', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'measurement_cbm') = 'number' then (v_data ->> 'measurement_cbm')::numeric else null end,
      nullif(v_data ->> 'freight_payment_terms', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'declared_value') = 'number' then (v_data ->> 'declared_value')::numeric else null end,
      nullif(v_data ->> 'declared_currency', ''),
      v_hs_codes
    )
    returning id into v_shipment_id;
  end if;

  if v_shipment_id is null then
    raise exception using errcode = 'P0001', message = 'Shipment could not be safely resolved.';
  end if;

  update public.documents
     set shipment_id = v_shipment_id,
         extraction_review_status = 'approved',
         approved_at = pg_catalog.now(),
         approved_by = (select auth.uid())
   where id = v_document.id
     and organization_id = v_document.organization_id
     and extraction_review_status = 'pending';

  if not found then
    raise exception using errcode = '55000', message = 'Document review state changed before approval completed.';
  end if;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_document.organization_id,
    (select auth.uid()),
    'document.review_approved',
    'document',
    v_document.id,
    pg_catalog.jsonb_build_object(
      'decision', 'approve',
      'shipment_id', v_shipment_id,
      'document_type', v_document.document_type
    )
  );

  return pg_catalog.jsonb_build_object(
    'decision', 'approved',
    'document_id', v_document.id,
    'shipment_id', v_shipment_id
  );
end;
$function$;

revoke all on function public.review_kyrqen_document(uuid, text) from public, anon;
grant execute on function public.review_kyrqen_document(uuid, text) to authenticated;

commit;
