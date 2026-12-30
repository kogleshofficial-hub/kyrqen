-- KYRQEN CORE SCHEMA
-- Multi-tenant freight document intelligence foundation.
-- Apply only to the Supabase project intentionally assigned to Kyrqen.

begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

do $$ begin
  create type public.organization_role as enum ('owner', 'admin', 'org_admin', 'ops', 'senior_operator', 'junior_clerk', 'finance', 'viewer', 'auditor', 'compliance_auditor');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.document_type as enum (
    'bill_of_lading', 'commercial_invoice', 'packing_list',
    'customs_declaration', 'other', 'unknown'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.document_status as enum (
    'uploaded', 'processing', 'processed', 'needs_review', 'failed'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.shipment_status as enum (
    'document_received', 'booked', 'in_transit', 'arrived', 'delivered', 'exception'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 150),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.organization_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.shipments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  reference text,
  tracking_number text,
  carrier text,
  vessel_or_flight_number text,
  shipper text,
  consignee text,
  origin_port text,
  destination_port text,
  container_numbers text[] not null default array[]::text[],
  gross_weight numeric(14,3) check (gross_weight is null or gross_weight > 0),
  weight_unit text check (weight_unit is null or weight_unit in ('kg', 'lb', 'mt', 'ton')),
  incoterms text,
  cargo_description text,
  status public.shipment_status not null default 'document_received',
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, tracking_number)
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid,
  document_type public.document_type not null default 'unknown',
  processing_status public.document_status not null default 'uploaded',
  file_name text not null check (length(file_name) between 1 and 150),
  content_type text not null default 'application/pdf' check (content_type = 'application/pdf'),
  file_size bigint not null check (file_size between 1 and 4194304),
  sha256 char(64) not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null check (storage_path like organization_id::text || '/%'),
  extracted_data jsonb,
  missing_fields text[] not null default array[]::text[],
  processing_error text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint documents_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete set null (shipment_id),
  unique (storage_path),
  unique (organization_id, id)
);

create table if not exists public.tracking_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  event_code text not null check (length(event_code) between 1 and 80),
  event_description text,
  location text,
  occurred_at timestamptz not null default now(),
  source text not null default 'manual',
  payload jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (length(action) between 1 and 120),
  entity_type text not null check (length(entity_type) between 1 and 80),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_members_user on public.organization_members(user_id);
create index if not exists idx_shipments_org_status on public.shipments(organization_id, status);
create index if not exists idx_shipments_org_created on public.shipments(organization_id, created_at desc);
create index if not exists idx_shipments_org_tracking on public.shipments(organization_id, tracking_number);
create index if not exists idx_documents_org_created on public.documents(organization_id, created_at desc);
create index if not exists idx_documents_uploader_created on public.documents(uploaded_by, created_at desc);
create index if not exists idx_tracking_events_shipment on public.tracking_events(organization_id, shipment_id, occurred_at desc);
create index if not exists idx_audit_org_created on public.audit_logs(organization_id, created_at desc);

-- SECURITY DEFINER is deliberately limited to private helper/trigger functions.
-- Empty search_path and fully-qualified object references prevent search_path attacks.
create or replace function private.is_org_member(
  p_organization_id uuid,
  p_allowed_roles public.organization_role[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members as member
    where member.organization_id = p_organization_id
      and member.user_id = (select auth.uid())
      and (p_allowed_roles is null or member.role = any(p_allowed_roles))
  );
$$;
revoke all on function private.is_org_member(uuid, public.organization_role[]) from public, anon;
grant execute on function private.is_org_member(uuid, public.organization_role[]) to authenticated;

create or replace function private.add_creator_as_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_members (organization_id, user_id, role)
  values (new.id, new.created_by, 'owner');
  return new;
end;
$$;
revoke all on function private.add_creator_as_owner() from public, anon, authenticated;
drop trigger if exists organizations_add_creator_owner on public.organizations;
create trigger organizations_add_creator_owner
  after insert on public.organizations
  for each row execute function private.add_creator_as_owner();

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function private.touch_updated_at() from public, anon, authenticated;
drop trigger if exists organizations_touch_updated_at on public.organizations;
create trigger organizations_touch_updated_at
  before update on public.organizations
  for each row execute function private.touch_updated_at();
drop trigger if exists shipments_touch_updated_at on public.shipments;
create trigger shipments_touch_updated_at
  before update on public.shipments
  for each row execute function private.touch_updated_at();

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.shipments enable row level security;
alter table public.documents enable row level security;
alter table public.tracking_events enable row level security;
alter table public.audit_logs enable row level security;

-- Organizations
 drop policy if exists organizations_select on public.organizations;
create policy organizations_select on public.organizations
  for select to authenticated
  using (created_by = (select auth.uid()) or private.is_org_member(id));
drop policy if exists organizations_insert on public.organizations;
create policy organizations_insert on public.organizations
  for insert to authenticated
  with check (created_by = (select auth.uid()));
drop policy if exists organizations_update on public.organizations;
create policy organizations_update on public.organizations
  for update to authenticated
  using (private.is_org_member(id, array['owner', 'admin']::public.organization_role[]))
  with check (private.is_org_member(id, array['owner', 'admin']::public.organization_role[]));
drop policy if exists organizations_delete on public.organizations;
create policy organizations_delete on public.organizations
  for delete to authenticated
  using (private.is_org_member(id, array['owner']::public.organization_role[]));

-- Memberships: owner membership is created only by the trigger above.
drop policy if exists members_select on public.organization_members;
create policy members_select on public.organization_members
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_member(organization_id));
drop policy if exists members_admin_insert on public.organization_members;
create policy members_admin_insert on public.organization_members
  for insert to authenticated
  with check (
    role <> 'owner'
    and private.is_org_member(
      organization_id,
      array['owner', 'admin']::public.organization_role[]
    )
  );
drop policy if exists members_admin_delete on public.organization_members;
create policy members_admin_delete on public.organization_members
  for delete to authenticated
  using (
    role <> 'owner'
    and private.is_org_member(
      organization_id,
      array['owner', 'admin']::public.organization_role[]
    )
  );

-- Shipments
drop policy if exists shipments_select on public.shipments;
create policy shipments_select on public.shipments
  for select to authenticated
  using (private.is_org_member(organization_id));
drop policy if exists shipments_insert on public.shipments;
create policy shipments_insert on public.shipments
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(
      organization_id,
      array['owner', 'admin', 'ops']::public.organization_role[]
    )
  );
drop policy if exists shipments_update on public.shipments;
create policy shipments_update on public.shipments
  for update to authenticated
  using (private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[]))
  with check (private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[]));
drop policy if exists shipments_delete on public.shipments;
create policy shipments_delete on public.shipments
  for delete to authenticated
  using (private.is_org_member(organization_id, array['owner', 'admin']::public.organization_role[]));

-- Documents
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using (private.is_org_member(organization_id));
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[])
  );
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents
  for update to authenticated
  using (private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[]))
  with check (
    private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[])
    and storage_path like organization_id::text || '/%'
  );
drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents
  for delete to authenticated
  using (private.is_org_member(organization_id, array['owner', 'admin']::public.organization_role[]));

-- Tracking events are append-only from the authenticated Data API.
drop policy if exists tracking_events_select on public.tracking_events;
create policy tracking_events_select on public.tracking_events
  for select to authenticated
  using (private.is_org_member(organization_id));
drop policy if exists tracking_events_insert on public.tracking_events;
create policy tracking_events_insert on public.tracking_events
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[])
  );

-- Audit events are visible only to owners/admins and append-only to client roles.
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (private.is_org_member(organization_id, array['owner', 'admin']::public.organization_role[]));
drop policy if exists audit_logs_insert on public.audit_logs;
create policy audit_logs_insert on public.audit_logs
  for insert to authenticated
  with check (actor_id = (select auth.uid()) and private.is_org_member(organization_id));

-- Explicit grants are required independently of RLS when the Data API exposes public.
grant usage on schema public to authenticated;
grant usage on type public.organization_role, public.document_type,
  public.document_status, public.shipment_status to authenticated;
revoke all on public.organizations, public.organization_members, public.shipments,
  public.documents, public.tracking_events, public.audit_logs from anon;

grant select on public.organizations, public.organization_members, public.shipments,
  public.documents, public.tracking_events, public.audit_logs to authenticated;
grant insert (name, slug, created_by) on public.organizations to authenticated;
grant update (name, slug, updated_at) on public.organizations to authenticated;
grant delete on public.organizations to authenticated;
grant insert (organization_id, user_id, role) on public.organization_members to authenticated;
grant delete on public.organization_members to authenticated;
grant insert (
  organization_id, reference, tracking_number, carrier, vessel_or_flight_number,
  shipper, consignee, origin_port, destination_port, container_numbers,
  gross_weight, weight_unit, incoterms, cargo_description, status, created_by, updated_by
) on public.shipments to authenticated;
grant update (
  reference, tracking_number, carrier, vessel_or_flight_number, shipper, consignee,
  origin_port, destination_port, container_numbers, gross_weight, weight_unit,
  incoterms, cargo_description, status, updated_by, updated_at
) on public.shipments to authenticated;
grant delete on public.shipments to authenticated;
grant insert (
  organization_id, shipment_id, document_type, processing_status, file_name,
  content_type, file_size, sha256, storage_path, uploaded_by
) on public.documents to authenticated;
grant update (shipment_id, document_type, processing_status, extracted_data, missing_fields, processing_error)
  on public.documents to authenticated;
grant delete on public.documents to authenticated;
grant insert (
  organization_id, shipment_id, event_code, event_description, location,
  occurred_at, source, payload, created_by
) on public.tracking_events to authenticated;
grant insert (
  organization_id, actor_id, action, entity_type, entity_id, metadata
) on public.audit_logs to authenticated;

-- Private bucket; folder segment 1 must be the canonical organization UUID.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shipment-documents', 'shipment-documents', false, 4194304, array['application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists kyrqen_documents_select on storage.objects;
create policy kyrqen_documents_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'shipment-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.is_org_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );
drop policy if exists kyrqen_documents_insert on storage.objects;
create policy kyrqen_documents_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'shipment-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.is_org_member(
        ((storage.foldername(name))[1])::uuid,
        array['owner', 'admin', 'ops']::public.organization_role[]
      )
      else false
    end
  );
drop policy if exists kyrqen_documents_delete on storage.objects;
create policy kyrqen_documents_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'shipment-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.is_org_member(
        ((storage.foldername(name))[1])::uuid,
        array['owner', 'admin']::public.organization_role[]
      )
      else false
    end
  );

commit;
