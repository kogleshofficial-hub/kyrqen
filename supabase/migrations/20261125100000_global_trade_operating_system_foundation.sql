-- Kyrqen Global Trade Operating System
-- Step 1: enterprise data foundation, tenant roles, append-only audit and approval gate.
--
-- Canonical source-of-truth tables already present in Kyrqen:
--   organizations, organization_members, shipments, documents
--
-- Compatibility contract:
--   public.shipment_documents is a security-invoker view over public.documents.
--   public.extracted_fields stores normalized, source-linked field evidence.
--   public.reconciliation_findings stores durable operator-reviewed findings.
--   public.shipment_audit_events is append-only and trigger-written.
--   public.scoped_share_tokens stores SHA-256 hashes only. Raw tokens are never stored.
--
-- This migration is additive. It does not replace the existing transactional
-- review_kyrqen_document RPC, document SHA-256 fingerprints or private storage.

begin;

-- ---------------------------------------------------------------------------
-- 1. Map existing membership roles to the four enterprise access profiles.
--    The legacy enum remains intact so existing application code and RPCs keep
--    working. New policy checks use the generated access_profile column.
-- ---------------------------------------------------------------------------

alter table public.organization_members
  add column if not exists access_profile text not null default 'external_viewer';

update public.organization_members
   set access_profile = case role::text
     when 'owner' then 'admin'
     when 'admin' then 'admin'
     when 'ops' then 'operator'
     when 'finance' then 'auditor'
     when 'viewer' then 'external_viewer'
     else 'external_viewer'
   end;

do $migration$
begin
  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.organization_members'::regclass
       and conname = 'organization_members_access_profile_check'
  ) then
    alter table public.organization_members
      add constraint organization_members_access_profile_check
      check (access_profile in ('admin', 'operator', 'auditor', 'external_viewer'));
  end if;
end;
$migration$;

create or replace function private.kyrqen_sync_member_access_profile()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.access_profile := case new.role::text
    when 'owner' then 'admin'
    when 'admin' then 'admin'
    when 'ops' then 'operator'
    when 'finance' then 'auditor'
    when 'viewer' then 'external_viewer'
    else 'external_viewer'
  end;
  return new;
end;
$function$;

revoke all on function private.kyrqen_sync_member_access_profile() from public, anon, authenticated;
drop trigger if exists organization_members_sync_access_profile on public.organization_members;
create trigger organization_members_sync_access_profile
  before insert or update of role, access_profile
  on public.organization_members
  for each row execute function private.kyrqen_sync_member_access_profile();

comment on column public.organization_members.access_profile is
  'Database-maintained enterprise profile: owner/admin -> admin, ops -> operator, finance -> auditor, viewer -> external_viewer.';

create or replace function private.kyrqen_has_trade_access_profile(
  p_organization_id uuid,
  p_profiles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
        from public.organization_members as member
       where member.organization_id = p_organization_id
         and member.user_id = (select auth.uid())
         and member.access_profile = any(coalesce(p_profiles, array[]::text[]))
    );
$function$;

revoke all on function private.kyrqen_has_trade_access_profile(uuid, text[]) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.kyrqen_has_trade_access_profile(uuid, text[]) to authenticated;

comment on function private.kyrqen_has_trade_access_profile(uuid, text[]) is
  'Checks authenticated workspace membership against generated enterprise access profiles.';

-- ---------------------------------------------------------------------------
-- 2. Normalize reconciliation findings.
--    The preceding V5 migration may already have created this table with
--    legacy severity labels. Normalize them without discarding findings.
-- ---------------------------------------------------------------------------

create table if not exists public.reconciliation_findings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  finding_code text not null check (length(finding_code) between 1 and 100),
  field_key text not null check (length(field_key) between 1 and 100),
  severity text not null default 'HIGH',
  status text not null default 'open',
  title text not null check (length(title) between 1 and 200),
  description text not null check (length(description) between 1 and 4000),
  expected_value jsonb,
  observed_value jsonb,
  source_document_ids uuid[] not null default array[]::uuid[],
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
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

alter table public.reconciliation_findings
  add column if not exists source_document_ids uuid[] not null default array[]::uuid[],
  add column if not exists expected_value jsonb,
  add column if not exists observed_value jsonb,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists resolved_by uuid references auth.users(id) on delete set null,
  add column if not exists resolved_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table public.reconciliation_findings
  alter column created_by set default auth.uid();

do $migration$
declare
  v_constraint record;
begin
  for v_constraint in
    select constraint_row.conname
      from pg_constraint as constraint_row
     where constraint_row.conrelid = 'public.reconciliation_findings'::regclass
       and constraint_row.contype = 'c'
       and pg_get_constraintdef(constraint_row.oid) ilike '%severity%'
  loop
    execute format(
      'alter table public.reconciliation_findings drop constraint %I',
      v_constraint.conname
    );
  end loop;

  update public.reconciliation_findings
     set severity = case lower(severity)
       when 'critical' then 'CRITICAL'
       when 'critical_review' then 'CRITICAL'
       when 'high' then 'HIGH'
       when 'warning' then 'MEDIUM'
       when 'medium' then 'MEDIUM'
       when 'advisory' then 'LOW'
       when 'low' then 'LOW'
       else 'LOW'
     end;

  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.reconciliation_findings'::regclass
       and conname = 'reconciliation_findings_severity_check'
  ) then
    alter table public.reconciliation_findings
      add constraint reconciliation_findings_severity_check
      check (severity in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW'));
  end if;

  for v_constraint in
    select constraint_row.conname
      from pg_constraint as constraint_row
     where constraint_row.conrelid = 'public.reconciliation_findings'::regclass
       and constraint_row.contype = 'c'
       and pg_get_constraintdef(constraint_row.oid) ilike '%status%'
  loop
    execute format(
      'alter table public.reconciliation_findings drop constraint %I',
      v_constraint.conname
    );
  end loop;

  update public.reconciliation_findings
     set status = case lower(status)
       when 'open' then 'open'
       when 'in_review' then 'in_review'
       when 'resolved' then 'resolved'
       when 'accepted' then 'accepted'
       when 'false_positive' then 'false_positive'
       else 'open'
     end;

  alter table public.reconciliation_findings
    add constraint reconciliation_findings_status_check
    check (status in ('open', 'in_review', 'resolved', 'accepted', 'false_positive'));

  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.reconciliation_findings'::regclass
       and conname = 'reconciliation_findings_org_id_id_key'
  ) then
    alter table public.reconciliation_findings
      add constraint reconciliation_findings_org_id_id_key unique (organization_id, id);
  end if;

  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.reconciliation_findings'::regclass
       and conname = 'reconciliation_findings_source_docs_check'
  ) then
    alter table public.reconciliation_findings
      add constraint reconciliation_findings_source_docs_check
      check (cardinality(source_document_ids) <= 100);
  end if;
end;
$migration$;

create index if not exists reconciliation_findings_org_status_idx
  on public.reconciliation_findings (organization_id, status, created_at desc);

create index if not exists reconciliation_findings_shipment_severity_idx
  on public.reconciliation_findings (organization_id, shipment_id, severity, status);

comment on table public.reconciliation_findings is
  'Durable, tenant-scoped validation and reconciliation findings. CRITICAL findings block document approval until resolved or accepted by an authorized operator.';

-- ---------------------------------------------------------------------------
-- 3. Normalized extracted field evidence.
--    A field is an extracted assertion, not a verified trade fact. A human
--    decision is represented separately by review_status and reviewer fields.
-- ---------------------------------------------------------------------------

create table if not exists public.extracted_fields (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  document_id uuid not null,
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_.]{0,127}$'),
  occurrence integer not null default 0 check (occurrence >= 0),
  field_value jsonb not null,
  normalized_value text,
  unit text,
  source_snippet text check (source_snippet is null or length(source_snippet) <= 4000),
  source_page integer check (source_page is null or source_page > 0),
  source_locator jsonb not null default '{}'::jsonb
    check (jsonb_typeof(source_locator) = 'object'),
  extraction_method text not null
    check (extraction_method in ('deterministic_parser', 'groq', 'openrouter', 'manual')),
  model_confidence numeric(5,4)
    check (model_confidence is null or (model_confidence >= 0 and model_confidence <= 1)),
  review_status text not null default 'pending'
    check (review_status in ('pending', 'accepted', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint extracted_fields_document_org_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete cascade,
  constraint extracted_fields_org_document_key_occurrence
    unique (organization_id, document_id, field_key, occurrence)
);

create index if not exists extracted_fields_org_document_idx
  on public.extracted_fields (organization_id, document_id, field_key);

create index if not exists extracted_fields_review_queue_idx
  on public.extracted_fields (organization_id, review_status, created_at desc);

comment on table public.extracted_fields is
  'Normalized extraction values with source snippets and page locators. Confidence is model-reported metadata, not verification.';

-- ---------------------------------------------------------------------------
-- 4. Tenant-safe finding sources.
--    The composite foreign keys prevent a finding from citing a document
--    owned by a different organization.
-- ---------------------------------------------------------------------------

create table if not exists public.reconciliation_finding_sources (
  organization_id uuid not null,
  finding_id uuid not null,
  document_id uuid not null,
  source_role text not null default 'evidence'
    check (source_role in ('primary', 'comparison', 'evidence')),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (organization_id, finding_id, document_id),
  constraint finding_sources_finding_org_fk
    foreign key (organization_id, finding_id)
    references public.reconciliation_findings(organization_id, id)
    on delete cascade,
  constraint finding_sources_document_org_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete cascade
);

create index if not exists finding_sources_document_idx
  on public.reconciliation_finding_sources (organization_id, document_id);

-- ---------------------------------------------------------------------------
-- 5. Append-only shipment audit stream.
--    Event rows cannot be updated, deleted or truncated by application roles.
--    Foreign keys retain shipment history and detach deleted source references.
-- ---------------------------------------------------------------------------

create table if not exists public.shipment_audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  document_id uuid,
  finding_id uuid,
  actor_id uuid references auth.users(id) on delete set null,
  actor_kind text not null default 'user' check (actor_kind in ('user', 'system')),
  event_type text not null check (event_type in (
    'shipment_created',
    'shipment_updated',
    'document_linked',
    'document_approved',
    'finding_created',
    'finding_status_changed'
  )),
  event_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(event_data) = 'object'),
  occurred_at timestamptz not null default clock_timestamp(),
  constraint shipment_audit_events_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete restrict,
  constraint shipment_audit_events_document_org_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete set null (document_id),
  constraint shipment_audit_events_finding_org_fk
    foreign key (organization_id, finding_id)
    references public.reconciliation_findings(organization_id, id)
    on delete set null (finding_id),
  constraint shipment_audit_events_org_id_id_key unique (organization_id, id)
);

create index if not exists shipment_audit_events_org_shipment_time_idx
  on public.shipment_audit_events (organization_id, shipment_id, occurred_at desc);

create index if not exists shipment_audit_events_org_type_time_idx
  on public.shipment_audit_events (organization_id, event_type, occurred_at desc);

comment on table public.shipment_audit_events is
  'Append-only shipment event history written by database triggers. Application clients have read access only.';

-- ---------------------------------------------------------------------------
-- 6. Scoped counterparty share tokens.
--    Only the SHA-256 token hash is stored. Token issuance and consumption are
--    server-side operations added in the portal module.
-- ---------------------------------------------------------------------------

create table if not exists public.scoped_share_tokens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid,
  token_hash character(64) not null unique
    check (token_hash ~ '^[0-9a-f]{64}$'),
  scope text not null
    check (scope in ('portal_contribution', 'client_tracking')),
  allowed_document_types text[] not null
    default array['consignment_note', 'delivery_order']::text[],
  max_uses integer,
  used_count integer not null default 0 check (used_count >= 0),
  recipient_email text check (recipient_email is null or length(recipient_email) <= 320),
  created_by uuid not null references auth.users(id) on delete restrict,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint scoped_share_tokens_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade,
  constraint scoped_share_tokens_allowed_types_check
    check (
      cardinality(allowed_document_types) > 0
      and array_position(allowed_document_types, null) is null
      and allowed_document_types <@ array[
        'bill_of_lading',
        'consignment_note',
        'commercial_invoice',
        'delivery_order',
        'packing_list',
        'air_waybill',
        'customs_declaration'
      ]::text[]
    ),
  constraint scoped_share_tokens_use_limit_check
    check (max_uses is null or max_uses > 0),
  constraint scoped_share_tokens_use_count_check
    check (max_uses is null or used_count <= max_uses),
  constraint scoped_share_tokens_scope_shipment_check
    check (scope <> 'client_tracking' or shipment_id is not null)
);

create index if not exists scoped_share_tokens_org_scope_expiry_idx
  on public.scoped_share_tokens (organization_id, scope, expires_at desc);

create index if not exists scoped_share_tokens_active_lookup_idx
  on public.scoped_share_tokens (token_hash, expires_at)
  where revoked_at is null;

comment on table public.scoped_share_tokens is
  'Capability tokens scoped to a workspace and optional shipment. Stores SHA-256 hashes only. Raw bearer tokens must be returned once at creation and never persisted.';

-- ---------------------------------------------------------------------------
-- 7. Compatibility view for shipment document consumers.
--    This is deliberately a view over documents, not a second document store.
--    security_invoker ensures the caller is subject to documents RLS.
-- ---------------------------------------------------------------------------

create or replace view public.shipment_documents
with (security_invoker = true)
as
select
  document.id,
  document.organization_id,
  document.shipment_id,
  document.document_type::text as document_type,
  document.processing_status::text as processing_status,
  document.extraction_review_status,
  document.file_name,
  document.content_type,
  document.file_size,
  document.sha256,
  document.extracted_data,
  document.field_evidence,
  document.missing_fields,
  document.uploaded_by,
  document.approved_by,
  document.approved_at,
  document.created_at
from public.documents as document;

revoke all on public.shipment_documents from public, anon;
grant select on public.shipment_documents to authenticated;

comment on view public.shipment_documents is
  'Security-invoker compatibility view over documents. The documents table remains the only canonical file record.';

-- ---------------------------------------------------------------------------
-- 8. RLS and least-privilege grants.
--    Admin, Operator and Auditor can read workspace operations data.
--    Only Admin and Operator can create or change operational records.
--    External_Viewer does not receive direct workspace-table access. Future
--    public portal reads are capability-token scoped server-side functions.
-- ---------------------------------------------------------------------------

alter table public.extracted_fields enable row level security;
alter table public.extracted_fields force row level security;
alter table public.reconciliation_findings enable row level security;
alter table public.reconciliation_findings force row level security;
alter table public.reconciliation_finding_sources enable row level security;
alter table public.reconciliation_finding_sources force row level security;
alter table public.shipment_audit_events enable row level security;
alter table public.shipment_audit_events force row level security;
alter table public.scoped_share_tokens enable row level security;
alter table public.scoped_share_tokens force row level security;

revoke all on public.extracted_fields from public, anon;
grant select, insert, update on public.extracted_fields to authenticated;

revoke all on public.reconciliation_findings from public, anon;
grant select, insert, update on public.reconciliation_findings to authenticated;

revoke all on public.reconciliation_finding_sources from public, anon;
grant select, insert on public.reconciliation_finding_sources to authenticated;

revoke all on public.shipment_audit_events from public, anon, authenticated;
grant select on public.shipment_audit_events to authenticated;

revoke all on public.scoped_share_tokens from public, anon;
grant select on public.scoped_share_tokens to authenticated;

-- Existing workspace metadata: external viewers do not enumerate workspace data.
drop policy if exists organizations_select on public.organizations;
create policy organizations_select
  on public.organizations
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or private.kyrqen_has_trade_access_profile(
      id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists organizations_update on public.organizations;
create policy organizations_update
  on public.organizations
  for update to authenticated
  using (private.kyrqen_has_trade_access_profile(id, array['admin']::text[]))
  with check (private.kyrqen_has_trade_access_profile(id, array['admin']::text[]));

drop policy if exists organizations_delete on public.organizations;
create policy organizations_delete
  on public.organizations
  for delete to authenticated
  using (private.kyrqen_has_trade_access_profile(id, array['admin']::text[]));

-- Membership directory: users see their own membership row; Admins manage the
-- workspace roster through the existing insert/delete permission boundary.
drop policy if exists members_select on public.organization_members;
create policy members_select
  on public.organization_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin']::text[]
    )
  );

-- Shipment access.
drop policy if exists shipments_select on public.shipments;
create policy shipments_select
  on public.shipments
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists shipments_insert on public.shipments;
create policy shipments_insert
  on public.shipments
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists shipments_update on public.shipments;
create policy shipments_update
  on public.shipments
  for update to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  )
  with check (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists shipments_delete on public.shipments;
create policy shipments_delete
  on public.shipments
  for delete to authenticated
  using (
    private.kyrqen_has_trade_access_profile(organization_id, array['admin']::text[])
  );

-- Document access. External viewers are excluded from the source-document store.
drop policy if exists documents_select on public.documents;
create policy documents_select
  on public.documents
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists documents_insert on public.documents;
create policy documents_insert
  on public.documents
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists documents_update on public.documents;
create policy documents_update
  on public.documents
  for update to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  )
  with check (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
    and storage_path like organization_id::text || '/%'
  );

drop policy if exists documents_delete on public.documents;
create policy documents_delete
  on public.documents
  for delete to authenticated
  using (
    private.kyrqen_has_trade_access_profile(organization_id, array['admin']::text[])
  );

-- Legacy discrepancy records receive the same role boundary as the new
-- normalized reconciliation_findings table.
drop policy if exists shipment_discrepancies_select on public.shipment_discrepancies;
create policy shipment_discrepancies_select
  on public.shipment_discrepancies
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists shipment_discrepancies_insert on public.shipment_discrepancies;
create policy shipment_discrepancies_insert
  on public.shipment_discrepancies
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists shipment_discrepancies_update on public.shipment_discrepancies;
create policy shipment_discrepancies_update
  on public.shipment_discrepancies
  for update to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  )
  with check (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

-- Extracted field evidence.
drop policy if exists extracted_fields_select on public.extracted_fields;
create policy extracted_fields_select
  on public.extracted_fields
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists extracted_fields_insert on public.extracted_fields;
create policy extracted_fields_insert
  on public.extracted_fields
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists extracted_fields_update on public.extracted_fields;
create policy extracted_fields_update
  on public.extracted_fields
  for update to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  )
  with check (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

-- Reconciliation findings and their normalized source links.
drop policy if exists reconciliation_findings_select on public.reconciliation_findings;
create policy reconciliation_findings_select
  on public.reconciliation_findings
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists reconciliation_findings_insert on public.reconciliation_findings;
create policy reconciliation_findings_insert
  on public.reconciliation_findings
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists reconciliation_findings_update on public.reconciliation_findings;
create policy reconciliation_findings_update
  on public.reconciliation_findings
  for update to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  )
  with check (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists finding_sources_select on public.reconciliation_finding_sources;
create policy finding_sources_select
  on public.reconciliation_finding_sources
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists finding_sources_insert on public.reconciliation_finding_sources;
create policy finding_sources_insert
  on public.reconciliation_finding_sources
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

-- Audit history is visible to operational and audit profiles, never writable
-- directly through the authenticated client.
drop policy if exists shipment_audit_events_select on public.shipment_audit_events;
create policy shipment_audit_events_select
  on public.shipment_audit_events
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

-- Remaining operational tables follow the same access-profile boundary.
drop policy if exists document_reconciliations_select on public.document_reconciliations;
create policy document_reconciliations_select
  on public.document_reconciliations
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists document_reconciliations_insert on public.document_reconciliations;
create policy document_reconciliations_insert
  on public.document_reconciliations
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists document_reconciliations_update on public.document_reconciliations;
create policy document_reconciliations_update
  on public.document_reconciliations
  for update to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  )
  with check (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists tracking_events_select on public.tracking_events;
create policy tracking_events_select
  on public.tracking_events
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists tracking_events_insert on public.tracking_events;
create policy tracking_events_insert
  on public.tracking_events
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

drop policy if exists invoice_audits_select on public.invoice_audits;
create policy invoice_audits_select
  on public.invoice_audits
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists invoice_audits_insert on public.invoice_audits;
create policy invoice_audits_insert
  on public.invoice_audits
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists invoice_audits_update on public.invoice_audits;
create policy invoice_audits_update
  on public.invoice_audits
  for update to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  )
  with check (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists invoice_audit_line_items_select on public.invoice_audit_line_items;
create policy invoice_audit_line_items_select
  on public.invoice_audit_line_items
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists invoice_audit_line_items_insert on public.invoice_audit_line_items;
create policy invoice_audit_line_items_insert
  on public.invoice_audit_line_items
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select
  on public.audit_logs
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator', 'auditor']::text[]
    )
  );

drop policy if exists audit_logs_insert on public.audit_logs;
create policy audit_logs_insert
  on public.audit_logs
  for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and action <> 'document.review_approved'
    and private.kyrqen_has_trade_access_profile(
      organization_id,
      array['admin', 'operator']::text[]
    )
  );

-- Share-token hashes are restricted to Admins. Issuance, validation, revocation
-- and consumption are handled by privileged server-side functions in Step 4.
drop policy if exists scoped_share_tokens_select on public.scoped_share_tokens;
create policy scoped_share_tokens_select
  on public.scoped_share_tokens
  for select to authenticated
  using (
    private.kyrqen_has_trade_access_profile(organization_id, array['admin']::text[])
  );

-- ---------------------------------------------------------------------------
-- 9. Finding integrity and serialization.
--    The shipment row lock serializes a new CRITICAL finding against an
--    approval transaction. A finding cannot cite a document from another org.
-- ---------------------------------------------------------------------------

create or replace function private.kyrqen_guard_reconciliation_finding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_document_id uuid;
begin
  perform 1
    from public.shipments as shipment
   where shipment.id = new.shipment_id
     and shipment.organization_id = new.organization_id
   for update;

  if not found then
    raise exception using
      errcode = '23503',
      message = 'The reconciliation finding shipment does not belong to this workspace.';
  end if;

  foreach v_document_id in array coalesce(new.source_document_ids, array[]::uuid[]) loop
    if not exists (
      select 1
        from public.documents as document
       where document.id = v_document_id
         and document.organization_id = new.organization_id
    ) then
      raise exception using
        errcode = '23503',
        message = 'Every finding source document must belong to the same workspace.';
    end if;
  end loop;

  if tg_op = 'INSERT' then
    if new.status in ('resolved', 'accepted', 'false_positive') then
      new.resolved_by := coalesce(new.resolved_by, (select auth.uid()));
      new.resolved_at := coalesce(new.resolved_at, clock_timestamp());
    else
      new.resolved_by := null;
      new.resolved_at := null;
    end if;
  elsif new.status in ('resolved', 'accepted', 'false_positive')
     and old.status not in ('resolved', 'accepted', 'false_positive') then
    new.resolved_by := (select auth.uid());
    new.resolved_at := clock_timestamp();
  elsif new.status not in ('resolved', 'accepted', 'false_positive') then
    new.resolved_by := null;
    new.resolved_at := null;
  end if;

  new.updated_at := clock_timestamp();
  return new;
end;
$function$;

revoke all on function private.kyrqen_guard_reconciliation_finding() from public, anon, authenticated;

drop trigger if exists reconciliation_findings_guard_integrity on public.reconciliation_findings;
create trigger reconciliation_findings_guard_integrity
  before insert or update of organization_id, shipment_id, source_document_ids, status
  on public.reconciliation_findings
  for each row execute function private.kyrqen_guard_reconciliation_finding();

create or replace function private.kyrqen_guard_finding_source_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1
      from public.reconciliation_findings as finding
     where finding.id = new.finding_id
       and finding.organization_id = new.organization_id
  ) then
    raise exception using
      errcode = '23503',
      message = 'The finding source link does not belong to this workspace.';
  end if;

  if not exists (
    select 1
      from public.documents as document
     where document.id = new.document_id
       and document.organization_id = new.organization_id
  ) then
    raise exception using
      errcode = '23503',
      message = 'The finding source document does not belong to this workspace.';
  end if;

  return new;
end;
$function$;

revoke all on function private.kyrqen_guard_finding_source_link() from public, anon, authenticated;
drop trigger if exists finding_sources_guard_integrity on public.reconciliation_finding_sources;
create trigger finding_sources_guard_integrity
  before insert or update on public.reconciliation_finding_sources
  for each row execute function private.kyrqen_guard_finding_source_link();

-- ---------------------------------------------------------------------------
-- 10. Database approval gate.
--     A draft can be approved only by a workspace Admin or Operator, only after
--     it is linked to a shipment, and only when no unresolved CRITICAL finding
--     exists for that shipment. The existing approval RPC remains the atomic
--     writer and its existing checks still execute.
-- ---------------------------------------------------------------------------

create or replace function private.kyrqen_guard_document_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_critical_count integer;
begin
  if tg_op = 'INSERT' then
    if new.shipment_id is not null
       or new.extraction_review_status = 'approved'
       or new.approved_at is not null
       or new.approved_by is not null then
      raise exception using
        errcode = '42501',
        message = 'A document must be created as an unlinked draft. Shipment linking occurs only through the approval transaction.';
    end if;
    return new;
  end if;

  if old.extraction_review_status = 'approved'
     and new.shipment_id is distinct from old.shipment_id then
    raise exception using
      errcode = '42501',
      message = 'An approved document cannot be moved to another shipment.';
  end if;

  if new.shipment_id is not null
     and new.extraction_review_status is distinct from 'approved' then
    raise exception using
      errcode = '42501',
      message = 'A document cannot be linked to a shipment before approval.';
  end if;

  if new.extraction_review_status = 'approved'
     and old.extraction_review_status is distinct from 'approved' then

    if old.extraction_review_status <> 'pending' then
      raise exception using
        errcode = '55000',
        message = 'Only a pending document draft can be approved.';
    end if;

    if new.shipment_id is null then
      raise exception using
        errcode = '55000',
        message = 'A shipment must be resolved inside the approval transaction.';
    end if;

    if new.approved_at is null
       or new.approved_by is null
       or new.approved_by is distinct from (select auth.uid()) then
      raise exception using
        errcode = '42501',
        message = 'Approval must be attributed to the authenticated operator.';
    end if;

    if not private.kyrqen_has_trade_access_profile(
      new.organization_id,
      array['admin', 'operator']::text[]
    ) then
      raise exception using
        errcode = '42501',
        message = 'Only a workspace Admin or Operator can approve a shipment document.';
    end if;

    -- Locking the shipment row serializes this check against concurrent
    -- reconciliation-finding inserts, whose trigger takes the same lock.
    perform 1
      from public.shipments as shipment
     where shipment.id = new.shipment_id
       and shipment.organization_id = new.organization_id
     for update;

    if not found then
      raise exception using
        errcode = '23503',
        message = 'The approved shipment does not belong to the document workspace.';
    end if;

    select count(*)::integer
      into v_critical_count
      from public.reconciliation_findings as finding
     where finding.organization_id = new.organization_id
       and finding.shipment_id = new.shipment_id
       and finding.severity = 'CRITICAL'
       and finding.status not in ('resolved', 'accepted', 'false_positive');

    if v_critical_count > 0 then
      raise exception using
        errcode = '23514',
        message = format(
          'Approval blocked: %s unresolved CRITICAL reconciliation finding(s) remain for this shipment.',
          v_critical_count
        );
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.kyrqen_guard_document_approval() from public, anon, authenticated;

drop trigger if exists documents_00_kyrqen_approval_guard on public.documents;
create trigger documents_00_kyrqen_approval_guard
  before insert or update of extraction_review_status, shipment_id, approved_at, approved_by
  on public.documents
  for each row execute function private.kyrqen_guard_document_approval();

-- ---------------------------------------------------------------------------
-- 11. Audit event writers.
--      All events are written inside the same database transaction as the
--      shipment/document/finding change that caused them.
-- ---------------------------------------------------------------------------

create or replace function private.kyrqen_record_shipment_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_type text;
  v_event_data jsonb;
begin
  if tg_op = 'INSERT' then
    v_event_type := 'shipment_created';
    v_event_data := jsonb_build_object('after', to_jsonb(new));
  else
    if (to_jsonb(new) - 'updated_at') is not distinct from (to_jsonb(old) - 'updated_at') then
      return new;
    end if;
    v_event_type := 'shipment_updated';
    v_event_data := jsonb_build_object(
      'before', to_jsonb(old),
      'after', to_jsonb(new)
    );
  end if;

  insert into public.shipment_audit_events (
    organization_id,
    shipment_id,
    actor_id,
    actor_kind,
    event_type,
    event_data
  ) values (
    new.organization_id,
    new.id,
    (select auth.uid()),
    case when (select auth.uid()) is null then 'system' else 'user' end,
    v_event_type,
    v_event_data
  );

  return new;
end;
$function$;

revoke all on function private.kyrqen_record_shipment_audit_event() from public, anon, authenticated;

drop trigger if exists shipments_record_enterprise_audit_event on public.shipments;
create trigger shipments_record_enterprise_audit_event
  after insert or update on public.shipments
  for each row execute function private.kyrqen_record_shipment_audit_event();

create or replace function private.kyrqen_record_document_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_type text;
begin
  if new.shipment_id is null then
    return new;
  end if;

  if new.extraction_review_status = 'approved'
     and old.extraction_review_status is distinct from 'approved' then
    v_event_type := 'document_approved';
  elsif new.shipment_id is distinct from old.shipment_id then
    v_event_type := 'document_linked';
  else
    return new;
  end if;

  insert into public.shipment_audit_events (
    organization_id,
    shipment_id,
    document_id,
    actor_id,
    actor_kind,
    event_type,
    event_data
  ) values (
    new.organization_id,
    new.shipment_id,
    new.id,
    (select auth.uid()),
    case when (select auth.uid()) is null then 'system' else 'user' end,
    v_event_type,
    jsonb_build_object(
      'document_type', new.document_type::text,
      'file_name', new.file_name,
      'sha256', new.sha256,
      'previous_review_status', old.extraction_review_status,
      'review_status', new.extraction_review_status,
      'approved_at', new.approved_at
    )
  );

  return new;
end;
$function$;

revoke all on function private.kyrqen_record_document_audit_event() from public, anon, authenticated;

drop trigger if exists documents_record_enterprise_audit_event on public.documents;
create trigger documents_record_enterprise_audit_event
  after update of extraction_review_status, shipment_id on public.documents
  for each row execute function private.kyrqen_record_document_audit_event();

create or replace function private.kyrqen_record_finding_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_type text;
begin
  if tg_op = 'INSERT' then
    v_event_type := 'finding_created';
  elsif new.status is distinct from old.status
     or new.severity is distinct from old.severity then
    v_event_type := 'finding_status_changed';
  else
    return new;
  end if;

  insert into public.shipment_audit_events (
    organization_id,
    shipment_id,
    finding_id,
    actor_id,
    actor_kind,
    event_type,
    event_data
  ) values (
    new.organization_id,
    new.shipment_id,
    new.id,
    (select auth.uid()),
    case when (select auth.uid()) is null then 'system' else 'user' end,
    v_event_type,
    jsonb_build_object(
      'finding_code', new.finding_code,
      'field_key', new.field_key,
      'severity', new.severity,
      'status', new.status,
      'title', new.title,
      'resolved_by', new.resolved_by,
      'resolved_at', new.resolved_at
    )
  );

  return new;
end;
$function$;

revoke all on function private.kyrqen_record_finding_audit_event() from public, anon, authenticated;

drop trigger if exists reconciliation_findings_record_enterprise_audit_event on public.reconciliation_findings;
create trigger reconciliation_findings_record_enterprise_audit_event
  after insert or update of status, severity on public.reconciliation_findings
  for each row execute function private.kyrqen_record_finding_audit_event();

-- ---------------------------------------------------------------------------
-- 12. Audit immutability.
--      No application role can mutate or truncate the append-only event stream.
-- ---------------------------------------------------------------------------

create or replace function private.kyrqen_prevent_audit_event_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  raise exception using
    errcode = '42501',
    message = 'Shipment audit events are immutable and cannot be updated, deleted or truncated.';
end;
$function$;

revoke all on function private.kyrqen_prevent_audit_event_mutation() from public, anon, authenticated;

drop trigger if exists shipment_audit_events_no_update_delete on public.shipment_audit_events;
create trigger shipment_audit_events_no_update_delete
  before update or delete on public.shipment_audit_events
  for each row execute function private.kyrqen_prevent_audit_event_mutation();

drop trigger if exists shipment_audit_events_no_truncate on public.shipment_audit_events;
create trigger shipment_audit_events_no_truncate
  before truncate on public.shipment_audit_events
  for each statement execute function private.kyrqen_prevent_audit_event_mutation();

-- ---------------------------------------------------------------------------
-- 13. Updated-at maintenance for normalized evidence and finding records.
-- ---------------------------------------------------------------------------

create or replace function private.kyrqen_touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$function$;

revoke all on function private.kyrqen_touch_updated_at() from public, anon, authenticated;

drop trigger if exists extracted_fields_touch_updated_at on public.extracted_fields;
create trigger extracted_fields_touch_updated_at
  before update on public.extracted_fields
  for each row execute function private.kyrqen_touch_updated_at();

drop trigger if exists reconciliation_findings_set_updated_at on public.reconciliation_findings;
drop trigger if exists reconciliation_findings_touch_updated_at on public.reconciliation_findings;
create trigger reconciliation_findings_touch_updated_at
  before update on public.reconciliation_findings
  for each row execute function private.kyrqen_touch_updated_at();

commit;
