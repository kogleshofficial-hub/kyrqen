-- Kyrqen production workflow upgrade
-- Additive and idempotent. Apply after the existing Kyrqen core, evidence,
-- approval-gate and least-privilege migrations. Existing business rows/files
-- are retained. This is not a replacement for the baseline core migration.

begin;

do $preflight$
begin
  if to_regclass('public.organizations') is null
    or to_regclass('public.organization_members') is null
    or to_regclass('public.shipments') is null
    or to_regclass('public.documents') is null
    or to_regclass('public.audit_logs') is null
    or to_regclass('public.tracking_events') is null
    or to_regclass('public.public_tracking_secrets') is null then
    raise exception 'Apply the Kyrqen core schema migrations before final_production_schema.sql.';
  end if;
  if to_regprocedure('private.is_org_member(uuid,public.organization_role[])') is null then
    raise exception 'Kyrqen tenant membership helper private.is_org_member is missing.';
  end if;
end
$preflight$;

-- Keep the original core tables as the canonical records. These columns are
-- additive; no existing shipment/document data is rewritten.
alter table public.organizations
  add column if not exists inbound_email_alias text;

create unique index if not exists idx_organizations_inbound_email_alias
  on public.organizations (inbound_email_alias)
  where inbound_email_alias is not null;

alter table public.documents
  add column if not exists source_email_message_id text,
  add column if not exists source_email_attachment_name text;

create index if not exists idx_documents_inbound_message
  on public.documents (organization_id, source_email_message_id)
  where source_email_message_id is not null;

create index if not exists idx_documents_org_sha256_created
  on public.documents (organization_id, sha256, created_at desc);

-- One immutable reconciliation snapshot per selected, approved document set.
create table if not exists public.document_reconciliations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  bill_of_lading_document_id uuid not null,
  commercial_invoice_document_id uuid not null,
  packing_list_document_id uuid not null,
  status text not null default 'review_required'
    check (status in ('aligned', 'review_required')),
  findings jsonb not null default '[]'::jsonb
    check (jsonb_typeof(findings) = 'array'),
  summary text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_reconciliations_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id) on delete cascade,
  constraint document_reconciliations_bl_org_fk
    foreign key (organization_id, bill_of_lading_document_id)
    references public.documents(organization_id, id) on delete restrict,
  constraint document_reconciliations_invoice_org_fk
    foreign key (organization_id, commercial_invoice_document_id)
    references public.documents(organization_id, id) on delete restrict,
  constraint document_reconciliations_packing_org_fk
    foreign key (organization_id, packing_list_document_id)
    references public.documents(organization_id, id) on delete restrict,
  constraint document_reconciliations_document_set_key
    unique (
      organization_id,
      shipment_id,
      bill_of_lading_document_id,
      commercial_invoice_document_id,
      packing_list_document_id
    )
);

create index if not exists idx_document_reconciliations_org_created
  on public.document_reconciliations (organization_id, created_at desc);
create index if not exists idx_document_reconciliations_shipment
  on public.document_reconciliations (organization_id, shipment_id, created_at desc);

alter table public.document_reconciliations enable row level security;

drop policy if exists document_reconciliations_select on public.document_reconciliations;
create policy document_reconciliations_select
  on public.document_reconciliations
  for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists document_reconciliations_insert on public.document_reconciliations;
create policy document_reconciliations_insert
  on public.document_reconciliations
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(
      organization_id,
      array['owner'::public.organization_role, 'admin'::public.organization_role, 'ops'::public.organization_role]
    )
  );

drop policy if exists document_reconciliations_update on public.document_reconciliations;
create policy document_reconciliations_update
  on public.document_reconciliations
  for update to authenticated
  using (
    private.is_org_member(
      organization_id,
      array['owner'::public.organization_role, 'admin'::public.organization_role, 'ops'::public.organization_role]
    )
  )
  with check (
    private.is_org_member(
      organization_id,
      array['owner'::public.organization_role, 'admin'::public.organization_role, 'ops'::public.organization_role]
    )
  );

revoke all on public.document_reconciliations from anon, authenticated;
grant select, insert, update on public.document_reconciliations to authenticated;

-- Tracking tokens are generated by the application from 256 bits of randomness.
-- Only the SHA-256 hex digest is persisted in public_tracking_secrets.token and
-- shipments.public_tracking_token_hash. The raw token is returned to the
-- operator once and is never stored.
create unique index if not exists idx_public_tracking_secrets_token_hash
  on public.public_tracking_secrets (token);

create or replace function public.register_kyrqen_tracking_token(
  p_shipment_id uuid,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $register_tracking$
declare
  v_organization_id uuid;
  v_approved boolean;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_shipment_id is null
    or p_token_hash is null
    or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid tracking-token request.';
  end if;

  select s.organization_id
    into v_organization_id
    from public.shipments as s
   where s.id = p_shipment_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Shipment not found.';
  end if;

  if not private.is_org_member(
    v_organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You cannot enable public tracking for this shipment.';
  end if;

  select exists (
    select 1
      from public.documents as d
     where d.organization_id = v_organization_id
       and d.shipment_id = p_shipment_id
       and d.extraction_review_status = 'approved'
       and d.approved_at is not null
  ) into v_approved;

  if not v_approved then
    raise exception using errcode = '55000', message = 'Public tracking is available only after an approved source document is linked.';
  end if;

  insert into public.public_tracking_secrets (organization_id, shipment_id, token)
  values (v_organization_id, p_shipment_id, p_token_hash)
  on conflict (organization_id, shipment_id)
  do update set token = excluded.token;

  update public.shipments
     set public_tracking_token_hash = p_token_hash,
         public_tracking_enabled = true
   where organization_id = v_organization_id
     and id = p_shipment_id;

  return jsonb_build_object('enabled', true);
end;
$register_tracking$;

revoke all on function public.register_kyrqen_tracking_token(uuid, text) from public, anon;
grant execute on function public.register_kyrqen_tracking_token(uuid, text) to authenticated;

-- This is a deliberate, narrow capability-token endpoint. It returns only a
-- public-safe shipment projection and allow-listed milestone events. It does
-- not expose shipper/consignee names, addresses, emails, phone numbers, source
-- PDFs, cargo descriptions, commercial values or internal audit metadata.
create or replace function public.get_kyrqen_public_tracking(p_token_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $public_tracking$
declare
  v_result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select jsonb_build_object(
    'shipment',
    jsonb_build_object(
      'reference', s.reference,
      'tracking_number', s.tracking_number,
      'carrier', s.carrier,
      'vessel_or_flight_number', s.vessel_or_flight_number,
      'origin_port', s.origin_port,
      'destination_port', s.destination_port,
      'origin_unlocode', s.origin_unlocode,
      'destination_unlocode', s.destination_unlocode,
      'container_numbers', s.container_numbers,
      'status', s.status,
      'updated_at', s.updated_at
    ),
    'events',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'event_code', safe_events.event_code,
          'label', safe_events.label,
          'location', safe_events.location,
          'occurred_at', safe_events.occurred_at
        )
        order by safe_events.occurred_at asc
      )
      from (
        select
          'document_verified'::text as event_code,
          'Document verified'::text as label,
          null::text as location,
          max(d.approved_at) as occurred_at
        from public.documents as d
        where d.organization_id = s.organization_id
          and d.shipment_id = s.id
          and d.extraction_review_status = 'approved'
          and d.approved_at is not null
        having count(*) > 0

        union all

        select
          e.event_code,
          case e.event_code
            when 'departed_origin' then 'Departed origin'
            when 'in_transit' then 'In transit'
            when 'arrived_at_port' then 'Arrived at port'
            when 'customs_cleared' then 'Customs cleared'
            when 'delivered' then 'Delivered'
            else null
          end as label,
          left(coalesce(e.location, ''), 120) as location,
          e.occurred_at
        from public.tracking_events as e
        where e.organization_id = s.organization_id
          and e.shipment_id = s.id
          and e.event_code in (
            'departed_origin',
            'in_transit',
            'arrived_at_port',
            'customs_cleared',
            'delivered'
          )
      ) as safe_events
    ), '[]'::jsonb)
  )
  into v_result
  from public.public_tracking_secrets as secret
  join public.shipments as s
    on s.organization_id = secret.organization_id
   and s.id = secret.shipment_id
  where secret.token = p_token_hash
    and s.public_tracking_enabled is true
    and s.public_tracking_token_hash = p_token_hash
    and exists (
      select 1
        from public.documents as d
       where d.organization_id = s.organization_id
         and d.shipment_id = s.id
         and d.extraction_review_status = 'approved'
    );

  return v_result;
end;
$public_tracking$;

revoke all on function public.get_kyrqen_public_tracking(text) from public;
grant execute on function public.get_kyrqen_public_tracking(text) to anon, authenticated;

-- Keep all source tracking credentials inaccessible through the Data API.
alter table public.public_tracking_secrets enable row level security;
revoke all on public.public_tracking_secrets from anon, authenticated;

commit;
