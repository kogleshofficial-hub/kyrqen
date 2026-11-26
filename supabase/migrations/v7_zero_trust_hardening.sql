-- Kyrqen V7 zero-trust tenant, storage, audit and approval hardening.
-- Additive migration for the existing Kyrqen schema. Existing document rows,
-- source fingerprints, review decisions and public tracking capabilities are retained.

alter type public.organization_role add value if not exists 'operator';
alter type public.organization_role add value if not exists 'auditor';
alter type public.organization_role add value if not exists 'external_viewer';

begin;

alter table public.organization_members
  add column if not exists member_status text not null default 'active';

do $v7$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.organization_members'::regclass
      and conname = 'organization_members_member_status_check'
  ) then
    alter table public.organization_members
      add constraint organization_members_member_status_check
      check (member_status in ('active', 'suspended', 'removed'));
  end if;
end;
$v7$;

alter table public.organizations
  add column if not exists plan_tier text not null default 'starter',
  add column if not exists monthly_shipment_limit integer not null default 25,
  add column if not exists current_month_shipments integer not null default 0,
  add column if not exists billing_cycle_start timestamptz not null default date_trunc('month', now()),
  add column if not exists is_founding_partner boolean not null default false;

alter table public.organizations
  drop constraint if exists organizations_monthly_shipment_limit_check;

update public.organizations
   set plan_tier = case when plan_tier in ('starter', 'growth', 'pro') then plan_tier else 'starter' end,
       monthly_shipment_limit = case
         when plan_tier = 'growth' then 500
         when plan_tier = 'pro' then 2147483647
         else 25
       end
 where plan_tier not in ('starter', 'growth', 'pro')
    or monthly_shipment_limit is null
    or (plan_tier = 'starter' and monthly_shipment_limit <> 25)
    or (plan_tier = 'growth' and monthly_shipment_limit <> 500)
    or (plan_tier = 'pro' and monthly_shipment_limit <> 2147483647);

alter table public.organizations
  alter column monthly_shipment_limit set not null,
  alter column is_founding_partner set default false;

update public.organizations as organization
   set current_month_shipments = (
         select pg_catalog.count(*)::integer
           from public.shipments as shipment
          where shipment.organization_id = organization.id
            and shipment.created_at >= date_trunc('month', now())
       ),
       billing_cycle_start = date_trunc('month', now());

do $v7$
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
        monthly_shipment_limit > 0
        and ((plan_tier = 'starter' and monthly_shipment_limit = 25)
          or (plan_tier = 'growth' and monthly_shipment_limit = 500)
          or (plan_tier = 'pro' and monthly_shipment_limit = 2147483647))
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
$v7$;

alter table public.documents
  add column if not exists file_sha256 text not null default '',
  add column if not exists storage_bucket text not null default 'shipment-documents';

alter table public.documents
  alter column file_sha256 set default '';

update public.documents
   set file_sha256 = pg_catalog.lower(pg_catalog.btrim(sha256))
 where file_sha256 is null or file_sha256 = '';

alter table public.documents
  alter column file_sha256 set not null;

do $v7$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.documents'::regclass
      and conname = 'documents_file_sha256_check'
  ) then
    alter table public.documents
      add constraint documents_file_sha256_check
      check (file_sha256 ~ '^[0-9a-f]{64}
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.file_sha256 := pg_catalog.lower(pg_catalog.btrim(new.sha256));
  if new.storage_bucket is null or new.storage_bucket = '' then
    new.storage_bucket := 'shipment-documents';
  end if;
  return new;
end;
$function$;

revoke all on function private.sync_document_file_sha256() from public, anon, authenticated;
drop trigger if exists documents_sync_file_sha256 on public.documents;
create trigger documents_sync_file_sha256
  before insert or update of sha256, storage_bucket on public.documents
  for each row execute function private.sync_document_file_sha256();

create index if not exists documents_org_file_sha256_idx
  on public.documents (organization_id, file_sha256);

create table if not exists public.document_extractions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null,
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  extraction_provider text not null,
  extracted_data jsonb not null,
  field_evidence jsonb not null default '{}'::jsonb,
  processing_status text not null check (processing_status in ('processed', 'needs_review', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_extractions_org_document_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete cascade,
  constraint document_extractions_org_document_unique
    unique (organization_id, document_id)
);

create index if not exists document_extractions_org_created_idx
  on public.document_extractions (organization_id, created_at desc);

create table if not exists public.shipment_documents (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  document_id uuid not null,
  linked_by uuid references auth.users(id) on delete set null,
  linked_at timestamptz not null default now(),
  primary key (organization_id, shipment_id, document_id),
  constraint shipment_documents_org_shipment_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade,
  constraint shipment_documents_org_document_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete cascade
);

create index if not exists shipment_documents_org_document_idx
  on public.shipment_documents (organization_id, document_id);

insert into public.shipment_documents (organization_id, shipment_id, document_id, linked_by, linked_at)
select d.organization_id, d.shipment_id, d.id, d.approved_by, coalesce(d.approved_at, d.created_at)
from public.documents as d
where d.shipment_id is not null
on conflict (organization_id, shipment_id, document_id) do nothing;

create table if not exists public.reconciliation_findings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  finding_code text not null check (length(finding_code) between 1 and 100),
  field_key text not null check (length(field_key) between 1 and 100),
  severity text not null check (severity in ('critical', 'critical_review', 'warning', 'advisory')),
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

alter table public.reconciliation_findings
  drop constraint if exists reconciliation_findings_severity_check;
alter table public.reconciliation_findings
  add constraint reconciliation_findings_severity_check
  check (severity in ('critical', 'critical_review', 'warning', 'advisory'));

create index if not exists reconciliation_findings_org_status_idx
  on public.reconciliation_findings (organization_id, status, created_at desc);
create index if not exists reconciliation_findings_shipment_idx
  on public.reconciliation_findings (organization_id, shipment_id, created_at desc);

create table if not exists public.public_tracking_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  token_hash char(64) not null check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default (now() + interval '30 days'),
  revoked_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint public_tracking_links_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade,
  constraint public_tracking_links_token_hash_unique unique (token_hash)
);

create index if not exists public_tracking_links_org_shipment_idx
  on public.public_tracking_links (organization_id, shipment_id, expires_at desc);

insert into public.public_tracking_links (
  organization_id, shipment_id, token_hash, expires_at, created_at
)
select secret.organization_id, secret.shipment_id, secret.token,
       now() + interval '30 days', secret.created_at
from public.public_tracking_secrets as secret
where secret.token ~ '^[0-9a-f]{64}$'
on conflict (token_hash) do nothing;

create table if not exists public.document_extraction_rate_limits (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);

create index if not exists document_extraction_rate_limits_window_idx
  on public.document_extraction_rate_limits (organization_id, requested_at desc);

alter table public.audit_logs
  add column if not exists prev_hash text,
  add column if not exists entry_hash text;

with recursive ordered_logs as (
  select
    log.id,
    log.organization_id,
    log.action,
    log.created_at,
    row_number() over (
      partition by log.organization_id
      order by log.created_at asc, log.id asc
    ) as row_num
  from public.audit_logs as log
),
hash_chain (
  id, organization_id, created_at, action, row_num, prev_hash, entry_hash
) as (
  select
    ordered.id,
    ordered.organization_id,
    ordered.created_at,
    ordered.action,
    ordered.row_num,
    'GENESIS'::text,
    encode(
      sha256(convert_to(
        'GENESIS' || '|' || ordered.id::text || '|' || ordered.organization_id::text
        || '|' || ordered.action || '|' || ordered.created_at::text,
        'UTF8'
      )),
      'hex'
    )
  from ordered_logs as ordered
  where ordered.row_num = 1

  union all

  select
    ordered.id,
    ordered.organization_id,
    ordered.created_at,
    ordered.action,
    ordered.row_num,
    chain.entry_hash,
    encode(
      sha256(convert_to(
        chain.entry_hash || '|' || ordered.id::text || '|' || ordered.organization_id::text
        || '|' || ordered.action || '|' || ordered.created_at::text,
        'UTF8'
      )),
      'hex'
    )
  from ordered_logs as ordered
  join hash_chain as chain
    on chain.organization_id = ordered.organization_id
   and ordered.row_num = chain.row_num + 1
)
update public.audit_logs as log
   set prev_hash = chain.prev_hash,
       entry_hash = chain.entry_hash
  from hash_chain as chain
 where chain.id = log.id
   and (log.prev_hash is null or log.entry_hash is null);

alter table public.audit_logs
  alter column prev_hash set not null,
  alter column entry_hash set not null;

create index if not exists audit_logs_org_entry_hash_idx
  on public.audit_logs (organization_id, created_at desc, id desc);

create or replace function private.audit_logs_hash_chain_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_previous_hash text;
  v_previous_created_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.organization_id::text, 0)
  );

  select log.entry_hash, log.created_at
    into v_previous_hash, v_previous_created_at
    from public.audit_logs as log
   where log.organization_id = new.organization_id
   order by log.created_at desc, log.id desc
   limit 1;

  if v_previous_created_at is not null then
    new.created_at := greatest(new.created_at, v_previous_created_at + interval '1 microsecond');
  end if;

  new.prev_hash := coalesce(v_previous_hash, 'GENESIS');
  new.entry_hash := encode(
    sha256(convert_to(
      coalesce(new.prev_hash, 'GENESIS') || '|' || new.id::text || '|'
      || new.organization_id::text || '|' || new.action || '|' || new.created_at::text,
      'UTF8'
    )),
    'hex'
  );
  return new;
end;
$function$;

create or replace function private.audit_logs_prevent_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  raise exception using
    errcode = '55000',
    message = 'Audit logs are append-only and cannot be modified or deleted';
end;
$function$;

revoke all on function private.audit_logs_hash_chain_before_insert() from public, anon, authenticated;
revoke all on function private.audit_logs_prevent_mutation() from public, anon, authenticated;

drop trigger if exists audit_logs_hash_chain_before_insert on public.audit_logs;
create trigger audit_logs_hash_chain_before_insert
  before insert on public.audit_logs
  for each row execute function private.audit_logs_hash_chain_before_insert();

drop trigger if exists audit_logs_prevent_mutation on public.audit_logs;
create trigger audit_logs_prevent_mutation
  before update or delete on public.audit_logs
  for each row execute function private.audit_logs_prevent_mutation();

revoke update, delete, truncate on table public.audit_logs from public, anon, authenticated;

create or replace function private.prevent_reviewed_document_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if old.extraction_review_status in ('approved', 'rejected') then
    raise exception using
      errcode = '55000',
      message = 'Reviewed source documents are immutable.';
  end if;
  return new;
end;
$function$;

revoke all on function private.prevent_reviewed_document_mutation() from public, anon, authenticated;
drop trigger if exists documents_prevent_reviewed_mutation on public.documents;
create trigger documents_prevent_reviewed_mutation
  before update on public.documents
  for each row execute function private.prevent_reviewed_document_mutation();

create or replace function private.prevent_reviewed_document_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if old.extraction_review_status in ('approved', 'rejected') then
    raise exception using
      errcode = '55000',
      message = 'Reviewed source documents are immutable.';
  end if;
  return new;
end;
$function$;

revoke all on function private.prevent_reviewed_document_mutation() from public, anon, authenticated;
drop trigger if exists documents_prevent_reviewed_mutation on public.documents;
create trigger documents_prevent_reviewed_mutation
  before update on public.documents
  for each row execute function private.prevent_reviewed_document_mutation();

create or replace function private.sync_document_extractions()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if new.extracted_data is null then
    delete from public.document_extractions
     where organization_id = new.organization_id
       and document_id = new.id;
    return new;
  end if;

  insert into public.document_extractions (
    organization_id,
    document_id,
    file_sha256,
    extraction_provider,
    extracted_data,
    field_evidence,
    processing_status,
    created_at,
    updated_at
  ) values (
    new.organization_id,
    new.id,
    pg_catalog.lower(pg_catalog.btrim(new.sha256)),
    new.extraction_provider,
    new.extracted_data,
    coalesce(new.field_evidence, '{}'::jsonb),
    case
      when new.processing_status::text in ('processed', 'needs_review') then new.processing_status::text
      else 'failed'
    end,
    new.created_at,
    now()
  )
  on conflict (organization_id, document_id)
  do update set
    file_sha256 = excluded.file_sha256,
    extraction_provider = excluded.extraction_provider,
    extracted_data = excluded.extracted_data,
    field_evidence = excluded.field_evidence,
    processing_status = excluded.processing_status,
    updated_at = now();

  return new;
end;
$function$;

revoke all on function private.sync_document_extractions() from public, anon, authenticated;
drop trigger if exists documents_sync_extractions on public.documents;
create trigger documents_sync_extractions
  after insert or update of extracted_data, field_evidence, extraction_provider, processing_status
  on public.documents
  for each row execute function private.sync_document_extractions();

insert into public.document_extractions (
  organization_id, document_id, file_sha256, extraction_provider,
  extracted_data, field_evidence, processing_status, created_at, updated_at
)
select
  document.organization_id,
  document.id,
  pg_catalog.lower(pg_catalog.btrim(document.sha256)),
  document.extraction_provider,
  document.extracted_data,
  coalesce(document.field_evidence, '{}'::jsonb),
  case
    when document.processing_status::text in ('processed', 'needs_review') then document.processing_status::text
    else 'failed'
  end,
  document.created_at,
  now()
from public.documents as document
where document.extracted_data is not null
on conflict (organization_id, document_id) do nothing;

create or replace function public.is_org_member(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1
      from public.organization_members as member
     where member.organization_id = target_org_id
       and member.user_id = auth.uid()
       and member.member_status = 'active'
       and member.role::text <> 'external_viewer'
  );
$function$;

create or replace function public.has_org_role(target_org_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1
      from public.organization_members as member
     where member.organization_id = target_org_id
       and member.user_id = auth.uid()
       and member.member_status = 'active'
       and member.role::text = any(coalesce(allowed_roles, array[]::text[]))
  );
$function$;

create or replace function private.is_org_member(
  p_organization_id uuid,
  p_allowed_roles public.organization_role[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
      from public.organization_members as member
     where member.organization_id = p_organization_id
       and member.user_id = (select auth.uid())
       and member.member_status = 'active'
       and (
         p_allowed_roles is null
         or member.role = any(p_allowed_roles)
         or (member.role::text = 'operator' and 'ops' = any(coalesce(p_allowed_roles::text[], array[]::text[])))
       )
  );
$function$;

revoke all on function public.is_org_member(uuid) from public, anon;
revoke all on function public.has_org_role(uuid, text[]) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.has_org_role(uuid, text[]) to authenticated;

create or replace function public.consume_document_extraction_rate_limit(p_organization_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_request_count integer;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if not public.is_org_member(p_organization_id)
    or not public.has_org_role(p_organization_id, array['owner', 'admin', 'ops', 'operator']) then
    raise exception using errcode = '42501', message = 'Active workspace membership is required.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_organization_id::text, 0)
  );

  delete from public.document_extraction_rate_limits as rate_limit
   where rate_limit.organization_id = p_organization_id
     and rate_limit.requested_at < now() - interval '60 seconds';

  insert into public.document_extraction_rate_limits (organization_id, user_id)
  values (p_organization_id, v_user_id);

  select pg_catalog.count(*)::integer
    into v_request_count
    from public.document_extraction_rate_limits as rate_limit
   where rate_limit.organization_id = p_organization_id
     and rate_limit.requested_at >= now() - interval '60 seconds';

  return v_request_count <= 20;
end;
$function$;

revoke all on function public.consume_document_extraction_rate_limit(uuid) from public, anon;
grant execute on function public.consume_document_extraction_rate_limit(uuid) to authenticated;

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
      or new.billing_cycle_start is distinct from old.billing_cycle_start
      or new.is_founding_partner is distinct from old.is_founding_partner
    ) then
    raise exception using
      errcode = '42501',
      message = 'Workspace plan entitlements can only be changed by a trusted administrative process.';
  end if;
  return new;
end;
$function$;

revoke all on function private.prevent_org_plan_tampering() from public, anon, authenticated;
drop trigger if exists organizations_prevent_plan_tampering_v7 on public.organizations;
create trigger organizations_prevent_plan_tampering_v7
  before update on public.organizations
  for each row execute function private.prevent_org_plan_tampering();

create or replace function private.enforce_kyrqen_shipment_quota()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_limit integer;
  v_used integer;
  v_cycle_start timestamptz;
  v_founding_partner boolean;
  v_cycle timestamptz := date_trunc('month', now());
begin
  select
    organization.monthly_shipment_limit,
    organization.current_month_shipments,
    organization.billing_cycle_start,
    organization.is_founding_partner
  into v_limit, v_used, v_cycle_start, v_founding_partner
  from public.organizations as organization
  where organization.id = new.organization_id
  for update;

  if not found then
    raise exception using errcode = '23503', message = 'Shipment workspace does not exist.';
  end if;

  if date_trunc('month', v_cycle_start) < v_cycle then
    v_used := 0;
  else
    v_used := coalesce(v_used, 0);
  end if;

  if not coalesce(v_founding_partner, false)
     and v_used >= coalesce(v_limit, 25) then
    raise exception using
      errcode = '54000',
      message = 'The workspace monthly shipment limit has been reached.';
  end if;

  update public.organizations
     set current_month_shipments = v_used + 1,
         billing_cycle_start = v_cycle
   where id = new.organization_id;

  return new;
end;
$function$;

revoke all on function private.enforce_kyrqen_shipment_quota() from public, anon, authenticated;
drop trigger if exists shipments_enforce_kyrqen_monthly_quota on public.shipments;
drop trigger if exists shipments_enforce_v7_monthly_quota on public.shipments;
create trigger shipments_enforce_v7_monthly_quota
  before insert on public.shipments
  for each row execute function private.enforce_kyrqen_shipment_quota();

create or replace function private.prevent_document_approval_with_critical_findings()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if old.extraction_review_status is distinct from 'pending'
    or new.extraction_review_status is distinct from 'approved' then
    return new;
  end if;

  if pg_catalog.current_setting('kyrqen.approval_document_id', true)
       is distinct from new.id::text
    or (select auth.uid()) is null
    or not private.is_org_member(
      new.organization_id,
      array['owner', 'admin', 'ops']::public.organization_role[]
    )
    or new.shipment_id is null
    or new.approved_at is null
    or new.approved_by is distinct from (select auth.uid()) then
    raise exception using
      errcode = '42501',
      message = 'A pending document can only be approved through the authorized shipment approval transaction.';
  end if;

  if exists (
    select 1
      from public.reconciliation_findings as finding
     where finding.organization_id = new.organization_id
       and finding.severity in ('critical', 'critical_review')
       and finding.status = 'open'
       and (
         (new.shipment_id is not null and finding.shipment_id = new.shipment_id)
         or new.id = any(finding.source_document_ids)
       )
  ) then
    raise exception using
      errcode = '55000',
      message = 'Approval is blocked while unresolved critical reconciliation findings exist.';
  end if;

  return new;
end;
$function$;

revoke all on function private.prevent_document_approval_with_critical_findings() from public, anon, authenticated;
drop trigger if exists documents_block_critical_approval on public.documents;
create trigger documents_block_critical_approval
  before update of extraction_review_status on public.documents
  for each row execute function private.prevent_document_approval_with_critical_findings();

create or replace function public.approve_document_to_shipment(p_document_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_document public.documents%rowtype;
  v_result jsonb;
  v_shipment_id uuid;
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select document.*
    into v_document
    from public.documents as document
   where document.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not public.has_org_role(
    v_document.organization_id,
    array['owner', 'admin', 'ops', 'operator']
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to approve this document.';
  end if;

  if v_document.processing_status::text <> 'processed'
    or v_document.extraction_review_status <> 'pending'
    or pg_catalog.cardinality(coalesce(v_document.missing_fields, array[]::text[])) > 0 then
    raise exception using errcode = '55000', message = 'This document is not ready for approval.';
  end if;

  if exists (
    select 1
      from public.reconciliation_findings as finding
     where finding.organization_id = v_document.organization_id
       and finding.severity in ('critical', 'critical_review')
       and finding.status = 'open'
       and (
         (v_document.shipment_id is not null and finding.shipment_id = v_document.shipment_id)
         or v_document.id = any(finding.source_document_ids)
       )
  ) then
    raise exception using errcode = '55000',
      message = 'Approval is blocked while unresolved critical reconciliation findings exist.';
  end if;

  perform pg_catalog.set_config('kyrqen.approval_document_id', v_document.id::text, true);
  v_result := public.review_kyrqen_document(p_document_id, 'approve');
  perform pg_catalog.set_config('kyrqen.approval_document_id', '', true);
  v_shipment_id := nullif(v_result ->> 'shipment_id', '')::uuid;

  if v_shipment_id is null then
    raise exception using errcode = 'P0001', message = 'The shipment approval transaction did not return a shipment ID.';
  end if;

  insert into public.shipment_documents (
    organization_id, shipment_id, document_id, linked_by
  ) values (
    v_document.organization_id, v_shipment_id, v_document.id, v_user_id
  )
  on conflict (organization_id, shipment_id, document_id) do nothing;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_document.organization_id,
    v_user_id,
    'shipment.document_approved_and_linked',
    'shipment',
    v_shipment_id,
    jsonb_build_object(
      'document_id', v_document.id,
      'document_sha256', v_document.sha256,
      'file_sha256', v_document.file_sha256
    )
  );

  return v_shipment_id;
end;
$function$;

revoke all on function public.approve_document_to_shipment(uuid) from public, anon;
grant execute on function public.approve_document_to_shipment(uuid) to authenticated;

create or replace function public.reject_kyrqen_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_document public.documents%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select document.*
    into v_document
    from public.documents as document
   where document.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not public.has_org_role(
    v_document.organization_id,
    array['owner', 'admin', 'ops', 'operator']
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to reject this document.';
  end if;

  if v_document.extraction_review_status <> 'pending' or v_document.shipment_id is not null then
    raise exception using errcode = '55000', message = 'Only pending, unlinked documents can be rejected.';
  end if;

  perform public.review_kyrqen_document(p_document_id, 'reject');
end;
$function$;

revoke all on function public.reject_kyrqen_document(uuid) from public, anon, authenticated;
grant execute on function public.reject_kyrqen_document(uuid) to authenticated;
revoke all on function public.review_kyrqen_document(uuid, text) from public, anon, authenticated;

create or replace function public.register_public_shipment_tracking_link(
  p_shipment_id uuid,
  p_token_hash text,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_organization_id uuid;
  v_link_id uuid;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'A valid SHA-256 token hash is required.';
  end if;

  if p_expires_at is not null
     and (p_expires_at <= now() or p_expires_at > now() + interval '30 days') then
    raise exception using errcode = '22023', message = 'Tracking link expiry must be within the next 30 days.';
  end if;

  select shipment.organization_id
    into v_organization_id
    from public.shipments as shipment
   where shipment.id = p_shipment_id;

  if v_organization_id is null
    or not public.has_org_role(v_organization_id, array['owner', 'admin', 'ops', 'operator']) then
    raise exception using errcode = '42501', message = 'You do not have permission to issue this tracking link.';
  end if;

  if not exists (
    select 1
      from public.documents as document
     where document.organization_id = v_organization_id
       and document.shipment_id = p_shipment_id
       and document.extraction_review_status = 'approved'
       and document.approved_at is not null
  ) then
    raise exception using errcode = '55000', message = 'A tracking link requires an approved source document.';
  end if;

  insert into public.public_tracking_links (
    organization_id, shipment_id, token_hash, expires_at, created_by
  ) values (
    v_organization_id,
    p_shipment_id,
    p_token_hash,
    coalesce(least(p_expires_at, now() + interval '30 days'), now() + interval '30 days'),
    v_user_id
  )
  returning id into v_link_id;

  return v_link_id;
end;
$function$;

revoke all on function public.register_public_shipment_tracking_link(uuid, text, timestamptz) from public, anon;
grant execute on function public.register_public_shipment_tracking_link(uuid, text, timestamptz) to authenticated;

create or replace function public.get_public_shipment_tracking(raw_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_token_hash text;
  v_result jsonb;
begin
  if raw_token is null or length(raw_token) < 32 or length(raw_token) > 256
    or raw_token !~ '^[A-Za-z0-9_-]+$' then
    return null;
  end if;

  v_token_hash := encode(sha256(convert_to(raw_token, 'UTF8')), 'hex');

  select jsonb_build_object(
    'tracking_reference',
      coalesce(
        shipment.reference,
        shipment.tracking_number,
        shipment.bill_of_lading_number,
        shipment.air_waybill_number
      ),
    'status', shipment.status::text,
    'origin_port', shipment.origin_port,
    'destination_port', shipment.destination_port,
    'carrier', shipment.carrier,
    'container_numbers', shipment.container_numbers,
    'milestones',
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'event', safe_events.event_label,
            'location', safe_events.location,
            'occurred_at', safe_events.occurred_at
          )
          order by safe_events.occurred_at asc
        )
        from (
          select
            'Document verified'::text as event_label,
            null::text as location,
            max(document.approved_at) as occurred_at
          from public.documents as document
          where document.organization_id = shipment.organization_id
            and document.shipment_id = shipment.id
            and document.extraction_review_status = 'approved'
            and document.approved_at is not null
          having count(*) > 0

          union all

          select
            case event.event_code
              when 'departed_origin' then 'Departed origin'
              when 'in_transit' then 'In transit'
              when 'arrived_at_port' then 'Arrived at port'
              when 'customs_cleared' then 'Customs cleared'
              when 'delivered' then 'Delivered'
              else null
            end as event_label,
            pg_catalog.left(coalesce(event.location, ''), 120) as location,
            event.occurred_at
          from public.tracking_events as event
          where event.organization_id = shipment.organization_id
            and event.shipment_id = shipment.id
            and event.event_code in (
              'departed_origin',
              'in_transit',
              'arrived_at_port',
              'customs_cleared',
              'delivered'
            )
        ) as safe_events
        where safe_events.event_label is not null
      ), '[]'::jsonb),
    'updated_at', shipment.updated_at
  )
    into v_result
    from public.public_tracking_links as link
    join public.shipments as shipment
      on shipment.organization_id = link.organization_id
     and shipment.id = link.shipment_id
   where link.token_hash = v_token_hash
     and link.expires_at > now()
     and link.revoked_at is null
     and exists (
       select 1
         from public.documents as document
        where document.organization_id = shipment.organization_id
          and document.shipment_id = shipment.id
          and document.extraction_review_status = 'approved'
     );

  return v_result;
end;
$function$;

revoke all on function public.get_public_shipment_tracking(text) from public;
grant execute on function public.get_public_shipment_tracking(text) to anon, authenticated;

revoke all on function public.get_kyrqen_public_tracking(text) from public, anon, authenticated;
revoke all on function public.register_kyrqen_tracking_token(uuid, text) from public, anon, authenticated;

-- The new public tracking RPC is the only anonymous path to shipment status.
alter table public.public_tracking_links enable row level security;
alter table public.public_tracking_links force row level security;
revoke all on public.public_tracking_links from public, anon, authenticated;

alter table public.document_extractions enable row level security;
alter table public.document_extractions force row level security;
revoke all on public.document_extractions from public, anon, authenticated;
grant select on public.document_extractions to authenticated;

alter table public.shipment_documents enable row level security;
alter table public.shipment_documents force row level security;
revoke all on public.shipment_documents from public, anon, authenticated;
grant select on public.shipment_documents to authenticated;

drop policy if exists document_extractions_v7_select on public.document_extractions;
create policy document_extractions_v7_select
  on public.document_extractions
  for select to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists shipment_documents_v7_select on public.shipment_documents;
create policy shipment_documents_v7_select
  on public.shipment_documents
  for select to authenticated
  using (public.is_org_member(organization_id));

alter table public.reconciliation_findings enable row level security;
alter table public.reconciliation_findings force row level security;
revoke all on public.reconciliation_findings from public, anon;
grant select, insert, update on public.reconciliation_findings to authenticated;

drop policy if exists reconciliation_findings_v7_select on public.reconciliation_findings;
create policy reconciliation_findings_v7_select
  on public.reconciliation_findings
  for select to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists reconciliation_findings_v7_insert on public.reconciliation_findings;
create policy reconciliation_findings_v7_insert
  on public.reconciliation_findings
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.has_org_role(organization_id, array['owner', 'admin', 'ops', 'operator', 'auditor'])
  );

drop policy if exists reconciliation_findings_v7_update on public.reconciliation_findings;
create policy reconciliation_findings_v7_update
  on public.reconciliation_findings
  for update to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'ops', 'operator', 'auditor']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'ops', 'operator', 'auditor']));

-- Authenticated clients may append only the document extraction event emitted by
-- the intake route. Approval, membership, billing and other audit entries are
-- written by narrow SECURITY DEFINER transactions.
drop policy if exists audit_logs_v7_insert_scope on public.audit_logs;
create policy audit_logs_v7_insert_scope
  on public.audit_logs as restrictive
  for insert to authenticated
  with check (
    actor_id = auth.uid()
    and action = 'document.extracted'
    and entity_type = 'document'
    and entity_id is not null
    and public.is_org_member(organization_id)
    and exists (
      select 1
        from public.documents as document
       where document.id = audit_logs.entity_id
         and document.organization_id = audit_logs.organization_id
    )
  );

drop policy if exists audit_logs_v7_auditor_select on public.audit_logs;
create policy audit_logs_v7_auditor_select
  on public.audit_logs
  for select to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'auditor']));

-- Force RLS and install restrictive tenant boundaries on every existing and new
-- organization-owned table. Existing permissive policies still enforce row-specific
-- ownership and workflow rules; these restrictive policies are an additional gate.
do $v7$
declare
  v_table record;
begin
  for v_table in
    select cls.relname
      from pg_class as cls
      join pg_namespace as ns on ns.oid = cls.relnamespace
     where ns.nspname = 'public'
       and cls.relkind in ('r', 'p')
       and cls.relname <> 'organizations'
       and exists (
         select 1
           from information_schema.columns as col
          where col.table_schema = 'public'
            and col.table_name = cls.relname
            and col.column_name = 'organization_id'
       )
  loop
    execute format('alter table public.%I enable row level security', v_table.relname);
    execute format('alter table public.%I force row level security', v_table.relname);
    execute format('revoke all on table public.%I from anon', v_table.relname);

    execute format('drop policy if exists v7_tenant_select on public.%I', v_table.relname);
    execute format(
      'create policy v7_tenant_select on public.%I as restrictive for select to authenticated using (public.is_org_member(organization_id))',
      v_table.relname
    );

    execute format('drop policy if exists v7_tenant_insert on public.%I', v_table.relname);
    execute format(
      'create policy v7_tenant_insert on public.%I as restrictive for insert to authenticated with check (public.is_org_member(organization_id))',
      v_table.relname
    );

    execute format('drop policy if exists v7_tenant_update on public.%I', v_table.relname);
    execute format(
      'create policy v7_tenant_update on public.%I as restrictive for update to authenticated using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id))',
      v_table.relname
    );

    execute format('drop policy if exists v7_tenant_delete on public.%I', v_table.relname);
    execute format(
      'create policy v7_tenant_delete on public.%I as restrictive for delete to authenticated using (public.has_org_role(organization_id, array[''owner'', ''admin'']))',
      v_table.relname
    );
  end loop;
end;
$v7$;

alter table public.organizations enable row level security;
alter table public.organizations force row level security;
revoke all on table public.organizations from anon;

drop policy if exists v7_organizations_select on public.organizations;
create policy v7_organizations_select
  on public.organizations as restrictive
  for select to authenticated
  using (created_by = auth.uid() or public.is_org_member(id));

drop policy if exists v7_organizations_insert on public.organizations;
create policy v7_organizations_insert
  on public.organizations as restrictive
  for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists v7_organizations_update on public.organizations;
create policy v7_organizations_update
  on public.organizations as restrictive
  for update to authenticated
  using (public.has_org_role(id, array['owner', 'admin']))
  with check (public.has_org_role(id, array['owner', 'admin']));

drop policy if exists v7_organizations_delete on public.organizations;
create policy v7_organizations_delete
  on public.organizations as restrictive
  for delete to authenticated
  using (public.has_org_role(id, array['owner', 'admin']));

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'freight-documents',
  'freight-documents',
  false,
  15728640,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']::text[]
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets
   set public = false,
       file_size_limit = 15728640,
       allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']::text[]
 where id = 'shipment-documents';

drop policy if exists counterparty_intake_guest_upload_select on storage.objects;
drop policy if exists counterparty_intake_guest_upload_delete on storage.objects;

drop policy if exists v7_freight_documents_select on storage.objects;
create policy v7_freight_documents_select
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.is_org_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

drop policy if exists v7_freight_documents_insert on storage.objects;
create policy v7_freight_documents_insert
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.has_org_role(((storage.foldername(name))[1])::uuid, array['owner', 'admin', 'ops', 'operator'])
      else false
    end
  );

drop policy if exists v7_freight_documents_update on storage.objects;
create policy v7_freight_documents_update
  on storage.objects
  for update to authenticated
  using (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.has_org_role(((storage.foldername(name))[1])::uuid, array['owner', 'admin', 'ops', 'operator'])
      else false
    end
  )
  with check (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.has_org_role(((storage.foldername(name))[1])::uuid, array['owner', 'admin', 'ops', 'operator'])
      else false
    end
  );

drop policy if exists v7_freight_documents_delete on storage.objects;
create policy v7_freight_documents_delete
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.has_org_role(((storage.foldername(name))[1])::uuid, array['owner', 'admin'])
      else false
    end
  );


-- Remove default PUBLIC execution from SECURITY DEFINER functions in the
-- exposed public schema. Explicit application grants and the single anonymous
-- tracking lookup are then retained.
do $v7$
declare
  v_function record;
begin
  for v_function in
    select procedure.oid::regprocedure as signature
      from pg_proc as procedure
      join pg_namespace as namespace on namespace.oid = procedure.pronamespace
     where namespace.nspname = 'public'
       and procedure.prosecdef
  loop
    execute format('revoke execute on function %s from public, anon', v_function.signature);
  end loop;
end;
$v7$;

grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.has_org_role(uuid, text[]) to authenticated;
grant execute on function public.consume_document_extraction_rate_limit(uuid) to authenticated;
grant execute on function public.approve_document_to_shipment(uuid) to authenticated;
grant execute on function public.register_public_shipment_tracking_link(uuid, text, timestamptz) to authenticated;
grant execute on function public.get_public_shipment_tracking(text) to anon, authenticated;
grant execute on function public.reject_kyrqen_document(uuid) to authenticated;
grant execute on function public.begin_kyrqen_document_retry(uuid, uuid) to authenticated;
grant execute on function public.finalize_kyrqen_document(uuid, uuid, text, text, jsonb, jsonb, text, text[], text) to authenticated;
grant execute on function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[]) to authenticated;

commit;
);
  end if;
end;
$v7$;

create or replace function private.sync_document_file_sha256()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.file_sha256 := pg_catalog.lower(pg_catalog.btrim(new.sha256));
  if new.storage_bucket is null or new.storage_bucket = '' then
    new.storage_bucket := 'shipment-documents';
  end if;
  return new;
end;
$function$;

revoke all on function private.sync_document_file_sha256() from public, anon, authenticated;
drop trigger if exists documents_sync_file_sha256 on public.documents;
create trigger documents_sync_file_sha256
  before insert or update of sha256, storage_bucket on public.documents
  for each row execute function private.sync_document_file_sha256();

create index if not exists documents_org_file_sha256_idx
  on public.documents (organization_id, file_sha256);

create table if not exists public.document_extractions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null,
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  extraction_provider text not null,
  extracted_data jsonb not null,
  field_evidence jsonb not null default '{}'::jsonb,
  processing_status text not null check (processing_status in ('processed', 'needs_review', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_extractions_org_document_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete cascade,
  constraint document_extractions_org_document_unique
    unique (organization_id, document_id)
);

create index if not exists document_extractions_org_created_idx
  on public.document_extractions (organization_id, created_at desc);

create table if not exists public.shipment_documents (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  document_id uuid not null,
  linked_by uuid references auth.users(id) on delete set null,
  linked_at timestamptz not null default now(),
  primary key (organization_id, shipment_id, document_id),
  constraint shipment_documents_org_shipment_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade,
  constraint shipment_documents_org_document_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete cascade
);

create index if not exists shipment_documents_org_document_idx
  on public.shipment_documents (organization_id, document_id);

insert into public.shipment_documents (organization_id, shipment_id, document_id, linked_by, linked_at)
select d.organization_id, d.shipment_id, d.id, d.approved_by, coalesce(d.approved_at, d.created_at)
from public.documents as d
where d.shipment_id is not null
on conflict (organization_id, shipment_id, document_id) do nothing;

create table if not exists public.reconciliation_findings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  finding_code text not null check (length(finding_code) between 1 and 100),
  field_key text not null check (length(field_key) between 1 and 100),
  severity text not null check (severity in ('critical', 'critical_review', 'warning', 'advisory')),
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

alter table public.reconciliation_findings
  drop constraint if exists reconciliation_findings_severity_check;
alter table public.reconciliation_findings
  add constraint reconciliation_findings_severity_check
  check (severity in ('critical', 'critical_review', 'warning', 'advisory'));

create index if not exists reconciliation_findings_org_status_idx
  on public.reconciliation_findings (organization_id, status, created_at desc);
create index if not exists reconciliation_findings_shipment_idx
  on public.reconciliation_findings (organization_id, shipment_id, created_at desc);

create table if not exists public.public_tracking_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  token_hash char(64) not null check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default (now() + interval '30 days'),
  revoked_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint public_tracking_links_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade,
  constraint public_tracking_links_token_hash_unique unique (token_hash)
);

create index if not exists public_tracking_links_org_shipment_idx
  on public.public_tracking_links (organization_id, shipment_id, expires_at desc);

insert into public.public_tracking_links (
  organization_id, shipment_id, token_hash, expires_at, created_at
)
select secret.organization_id, secret.shipment_id, secret.token,
       now() + interval '30 days', secret.created_at
from public.public_tracking_secrets as secret
where secret.token ~ '^[0-9a-f]{64}$'
on conflict (token_hash) do nothing;

create table if not exists public.document_extraction_rate_limits (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);

create index if not exists document_extraction_rate_limits_window_idx
  on public.document_extraction_rate_limits (organization_id, requested_at desc);

alter table public.audit_logs
  add column if not exists prev_hash text,
  add column if not exists entry_hash text;

with recursive ordered_logs as (
  select
    log.id,
    log.organization_id,
    log.action,
    log.created_at,
    row_number() over (
      partition by log.organization_id
      order by log.created_at asc, log.id asc
    ) as row_num
  from public.audit_logs as log
),
hash_chain (
  id, organization_id, created_at, action, row_num, prev_hash, entry_hash
) as (
  select
    ordered.id,
    ordered.organization_id,
    ordered.created_at,
    ordered.action,
    ordered.row_num,
    'GENESIS'::text,
    encode(
      sha256(convert_to(
        'GENESIS' || '|' || ordered.id::text || '|' || ordered.organization_id::text
        || '|' || ordered.action || '|' || ordered.created_at::text,
        'UTF8'
      )),
      'hex'
    )
  from ordered_logs as ordered
  where ordered.row_num = 1

  union all

  select
    ordered.id,
    ordered.organization_id,
    ordered.created_at,
    ordered.action,
    ordered.row_num,
    chain.entry_hash,
    encode(
      sha256(convert_to(
        chain.entry_hash || '|' || ordered.id::text || '|' || ordered.organization_id::text
        || '|' || ordered.action || '|' || ordered.created_at::text,
        'UTF8'
      )),
      'hex'
    )
  from ordered_logs as ordered
  join hash_chain as chain
    on chain.organization_id = ordered.organization_id
   and ordered.row_num = chain.row_num + 1
)
update public.audit_logs as log
   set prev_hash = chain.prev_hash,
       entry_hash = chain.entry_hash
  from hash_chain as chain
 where chain.id = log.id
   and (log.prev_hash is null or log.entry_hash is null);

alter table public.audit_logs
  alter column prev_hash set not null,
  alter column entry_hash set not null;

create index if not exists audit_logs_org_entry_hash_idx
  on public.audit_logs (organization_id, created_at desc, id desc);

create or replace function private.audit_logs_hash_chain_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_previous_hash text;
  v_previous_created_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.organization_id::text, 0)
  );

  select log.entry_hash, log.created_at
    into v_previous_hash, v_previous_created_at
    from public.audit_logs as log
   where log.organization_id = new.organization_id
   order by log.created_at desc, log.id desc
   limit 1;

  if v_previous_created_at is not null then
    new.created_at := greatest(new.created_at, v_previous_created_at + interval '1 microsecond');
  end if;

  new.prev_hash := coalesce(v_previous_hash, 'GENESIS');
  new.entry_hash := encode(
    sha256(convert_to(
      coalesce(new.prev_hash, 'GENESIS') || '|' || new.id::text || '|'
      || new.organization_id::text || '|' || new.action || '|' || new.created_at::text,
      'UTF8'
    )),
    'hex'
  );
  return new;
end;
$function$;

create or replace function private.audit_logs_prevent_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  raise exception using
    errcode = '55000',
    message = 'Audit logs are append-only and cannot be modified or deleted';
end;
$function$;

revoke all on function private.audit_logs_hash_chain_before_insert() from public, anon, authenticated;
revoke all on function private.audit_logs_prevent_mutation() from public, anon, authenticated;

drop trigger if exists audit_logs_hash_chain_before_insert on public.audit_logs;
create trigger audit_logs_hash_chain_before_insert
  before insert on public.audit_logs
  for each row execute function private.audit_logs_hash_chain_before_insert();

drop trigger if exists audit_logs_prevent_mutation on public.audit_logs;
create trigger audit_logs_prevent_mutation
  before update or delete on public.audit_logs
  for each row execute function private.audit_logs_prevent_mutation();

revoke update, delete, truncate on table public.audit_logs from public, anon, authenticated;

create or replace function private.prevent_reviewed_document_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if old.extraction_review_status in ('approved', 'rejected') then
    raise exception using
      errcode = '55000',
      message = 'Reviewed source documents are immutable.';
  end if;
  return new;
end;
$function$;

revoke all on function private.prevent_reviewed_document_mutation() from public, anon, authenticated;
drop trigger if exists documents_prevent_reviewed_mutation on public.documents;
create trigger documents_prevent_reviewed_mutation
  before update on public.documents
  for each row execute function private.prevent_reviewed_document_mutation();

create or replace function private.prevent_reviewed_document_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if old.extraction_review_status in ('approved', 'rejected') then
    raise exception using
      errcode = '55000',
      message = 'Reviewed source documents are immutable.';
  end if;
  return new;
end;
$function$;

revoke all on function private.prevent_reviewed_document_mutation() from public, anon, authenticated;
drop trigger if exists documents_prevent_reviewed_mutation on public.documents;
create trigger documents_prevent_reviewed_mutation
  before update on public.documents
  for each row execute function private.prevent_reviewed_document_mutation();

create or replace function private.sync_document_extractions()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if new.extracted_data is null then
    delete from public.document_extractions
     where organization_id = new.organization_id
       and document_id = new.id;
    return new;
  end if;

  insert into public.document_extractions (
    organization_id,
    document_id,
    file_sha256,
    extraction_provider,
    extracted_data,
    field_evidence,
    processing_status,
    created_at,
    updated_at
  ) values (
    new.organization_id,
    new.id,
    pg_catalog.lower(pg_catalog.btrim(new.sha256)),
    new.extraction_provider,
    new.extracted_data,
    coalesce(new.field_evidence, '{}'::jsonb),
    case
      when new.processing_status::text in ('processed', 'needs_review') then new.processing_status::text
      else 'failed'
    end,
    new.created_at,
    now()
  )
  on conflict (organization_id, document_id)
  do update set
    file_sha256 = excluded.file_sha256,
    extraction_provider = excluded.extraction_provider,
    extracted_data = excluded.extracted_data,
    field_evidence = excluded.field_evidence,
    processing_status = excluded.processing_status,
    updated_at = now();

  return new;
end;
$function$;

revoke all on function private.sync_document_extractions() from public, anon, authenticated;
drop trigger if exists documents_sync_extractions on public.documents;
create trigger documents_sync_extractions
  after insert or update of extracted_data, field_evidence, extraction_provider, processing_status
  on public.documents
  for each row execute function private.sync_document_extractions();

insert into public.document_extractions (
  organization_id, document_id, file_sha256, extraction_provider,
  extracted_data, field_evidence, processing_status, created_at, updated_at
)
select
  document.organization_id,
  document.id,
  pg_catalog.lower(pg_catalog.btrim(document.sha256)),
  document.extraction_provider,
  document.extracted_data,
  coalesce(document.field_evidence, '{}'::jsonb),
  case
    when document.processing_status::text in ('processed', 'needs_review') then document.processing_status::text
    else 'failed'
  end,
  document.created_at,
  now()
from public.documents as document
where document.extracted_data is not null
on conflict (organization_id, document_id) do nothing;

create or replace function public.is_org_member(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1
      from public.organization_members as member
     where member.organization_id = target_org_id
       and member.user_id = auth.uid()
       and member.member_status = 'active'
       and member.role::text <> 'external_viewer'
  );
$function$;

create or replace function public.has_org_role(target_org_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1
      from public.organization_members as member
     where member.organization_id = target_org_id
       and member.user_id = auth.uid()
       and member.member_status = 'active'
       and member.role::text = any(coalesce(allowed_roles, array[]::text[]))
  );
$function$;

create or replace function private.is_org_member(
  p_organization_id uuid,
  p_allowed_roles public.organization_role[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
      from public.organization_members as member
     where member.organization_id = p_organization_id
       and member.user_id = (select auth.uid())
       and member.member_status = 'active'
       and (
         p_allowed_roles is null
         or member.role = any(p_allowed_roles)
         or (member.role::text = 'operator' and 'ops' = any(coalesce(p_allowed_roles::text[], array[]::text[])))
       )
  );
$function$;

revoke all on function public.is_org_member(uuid) from public, anon;
revoke all on function public.has_org_role(uuid, text[]) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.has_org_role(uuid, text[]) to authenticated;

create or replace function public.consume_document_extraction_rate_limit(p_organization_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_request_count integer;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if not public.is_org_member(p_organization_id)
    or not public.has_org_role(p_organization_id, array['owner', 'admin', 'ops', 'operator']) then
    raise exception using errcode = '42501', message = 'Active workspace membership is required.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_organization_id::text, 0)
  );

  delete from public.document_extraction_rate_limits as rate_limit
   where rate_limit.organization_id = p_organization_id
     and rate_limit.requested_at < now() - interval '60 seconds';

  insert into public.document_extraction_rate_limits (organization_id, user_id)
  values (p_organization_id, v_user_id);

  select pg_catalog.count(*)::integer
    into v_request_count
    from public.document_extraction_rate_limits as rate_limit
   where rate_limit.organization_id = p_organization_id
     and rate_limit.requested_at >= now() - interval '60 seconds';

  return v_request_count <= 20;
end;
$function$;

revoke all on function public.consume_document_extraction_rate_limit(uuid) from public, anon;
grant execute on function public.consume_document_extraction_rate_limit(uuid) to authenticated;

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
      or new.billing_cycle_start is distinct from old.billing_cycle_start
      or new.is_founding_partner is distinct from old.is_founding_partner
    ) then
    raise exception using
      errcode = '42501',
      message = 'Workspace plan entitlements can only be changed by a trusted administrative process.';
  end if;
  return new;
end;
$function$;

revoke all on function private.prevent_org_plan_tampering() from public, anon, authenticated;
drop trigger if exists organizations_prevent_plan_tampering_v7 on public.organizations;
create trigger organizations_prevent_plan_tampering_v7
  before update on public.organizations
  for each row execute function private.prevent_org_plan_tampering();

create or replace function private.enforce_kyrqen_shipment_quota()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_limit integer;
  v_used integer;
  v_cycle_start timestamptz;
  v_founding_partner boolean;
  v_cycle timestamptz := date_trunc('month', now());
begin
  select
    organization.monthly_shipment_limit,
    organization.current_month_shipments,
    organization.billing_cycle_start,
    organization.is_founding_partner
  into v_limit, v_used, v_cycle_start, v_founding_partner
  from public.organizations as organization
  where organization.id = new.organization_id
  for update;

  if not found then
    raise exception using errcode = '23503', message = 'Shipment workspace does not exist.';
  end if;

  if date_trunc('month', v_cycle_start) < v_cycle then
    v_used := 0;
  else
    v_used := coalesce(v_used, 0);
  end if;

  if not coalesce(v_founding_partner, false)
     and v_used >= coalesce(v_limit, 25) then
    raise exception using
      errcode = '54000',
      message = 'The workspace monthly shipment limit has been reached.';
  end if;

  update public.organizations
     set current_month_shipments = v_used + 1,
         billing_cycle_start = v_cycle
   where id = new.organization_id;

  return new;
end;
$function$;

revoke all on function private.enforce_kyrqen_shipment_quota() from public, anon, authenticated;
drop trigger if exists shipments_enforce_kyrqen_monthly_quota on public.shipments;
drop trigger if exists shipments_enforce_v7_monthly_quota on public.shipments;
create trigger shipments_enforce_v7_monthly_quota
  before insert on public.shipments
  for each row execute function private.enforce_kyrqen_shipment_quota();

create or replace function private.prevent_document_approval_with_critical_findings()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if old.extraction_review_status is distinct from 'pending'
    or new.extraction_review_status is distinct from 'approved' then
    return new;
  end if;

  if pg_catalog.current_setting('kyrqen.approval_document_id', true)
       is distinct from new.id::text
    or (select auth.uid()) is null
    or not private.is_org_member(
      new.organization_id,
      array['owner', 'admin', 'ops']::public.organization_role[]
    )
    or new.shipment_id is null
    or new.approved_at is null
    or new.approved_by is distinct from (select auth.uid()) then
    raise exception using
      errcode = '42501',
      message = 'A pending document can only be approved through the authorized shipment approval transaction.';
  end if;

  if exists (
    select 1
      from public.reconciliation_findings as finding
     where finding.organization_id = new.organization_id
       and finding.severity in ('critical', 'critical_review')
       and finding.status = 'open'
       and (
         (new.shipment_id is not null and finding.shipment_id = new.shipment_id)
         or new.id = any(finding.source_document_ids)
       )
  ) then
    raise exception using
      errcode = '55000',
      message = 'Approval is blocked while unresolved critical reconciliation findings exist.';
  end if;

  return new;
end;
$function$;

revoke all on function private.prevent_document_approval_with_critical_findings() from public, anon, authenticated;
drop trigger if exists documents_block_critical_approval on public.documents;
create trigger documents_block_critical_approval
  before update of extraction_review_status on public.documents
  for each row execute function private.prevent_document_approval_with_critical_findings();

create or replace function public.approve_document_to_shipment(p_document_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_document public.documents%rowtype;
  v_result jsonb;
  v_shipment_id uuid;
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select document.*
    into v_document
    from public.documents as document
   where document.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not public.has_org_role(
    v_document.organization_id,
    array['owner', 'admin', 'ops', 'operator']
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to approve this document.';
  end if;

  if v_document.processing_status::text <> 'processed'
    or v_document.extraction_review_status <> 'pending'
    or pg_catalog.cardinality(coalesce(v_document.missing_fields, array[]::text[])) > 0 then
    raise exception using errcode = '55000', message = 'This document is not ready for approval.';
  end if;

  if exists (
    select 1
      from public.reconciliation_findings as finding
     where finding.organization_id = v_document.organization_id
       and finding.severity in ('critical', 'critical_review')
       and finding.status = 'open'
       and (
         (v_document.shipment_id is not null and finding.shipment_id = v_document.shipment_id)
         or v_document.id = any(finding.source_document_ids)
       )
  ) then
    raise exception using errcode = '55000',
      message = 'Approval is blocked while unresolved critical reconciliation findings exist.';
  end if;

  perform pg_catalog.set_config('kyrqen.approval_document_id', v_document.id::text, true);
  v_result := public.review_kyrqen_document(p_document_id, 'approve');
  perform pg_catalog.set_config('kyrqen.approval_document_id', '', true);
  v_shipment_id := nullif(v_result ->> 'shipment_id', '')::uuid;

  if v_shipment_id is null then
    raise exception using errcode = 'P0001', message = 'The shipment approval transaction did not return a shipment ID.';
  end if;

  insert into public.shipment_documents (
    organization_id, shipment_id, document_id, linked_by
  ) values (
    v_document.organization_id, v_shipment_id, v_document.id, v_user_id
  )
  on conflict (organization_id, shipment_id, document_id) do nothing;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_document.organization_id,
    v_user_id,
    'shipment.document_approved_and_linked',
    'shipment',
    v_shipment_id,
    jsonb_build_object(
      'document_id', v_document.id,
      'document_sha256', v_document.sha256,
      'file_sha256', v_document.file_sha256
    )
  );

  return v_shipment_id;
end;
$function$;

revoke all on function public.approve_document_to_shipment(uuid) from public, anon;
grant execute on function public.approve_document_to_shipment(uuid) to authenticated;

create or replace function public.reject_kyrqen_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_document public.documents%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select document.*
    into v_document
    from public.documents as document
   where document.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not public.has_org_role(
    v_document.organization_id,
    array['owner', 'admin', 'ops', 'operator']
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to reject this document.';
  end if;

  if v_document.extraction_review_status <> 'pending' or v_document.shipment_id is not null then
    raise exception using errcode = '55000', message = 'Only pending, unlinked documents can be rejected.';
  end if;

  perform public.review_kyrqen_document(p_document_id, 'reject');
end;
$function$;

revoke all on function public.reject_kyrqen_document(uuid) from public, anon, authenticated;
grant execute on function public.reject_kyrqen_document(uuid) to authenticated;
revoke all on function public.review_kyrqen_document(uuid, text) from public, anon, authenticated;

create or replace function public.register_public_shipment_tracking_link(
  p_shipment_id uuid,
  p_token_hash text,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_organization_id uuid;
  v_link_id uuid;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'A valid SHA-256 token hash is required.';
  end if;

  if p_expires_at is not null
     and (p_expires_at <= now() or p_expires_at > now() + interval '30 days') then
    raise exception using errcode = '22023', message = 'Tracking link expiry must be within the next 30 days.';
  end if;

  select shipment.organization_id
    into v_organization_id
    from public.shipments as shipment
   where shipment.id = p_shipment_id;

  if v_organization_id is null
    or not public.has_org_role(v_organization_id, array['owner', 'admin', 'ops', 'operator']) then
    raise exception using errcode = '42501', message = 'You do not have permission to issue this tracking link.';
  end if;

  if not exists (
    select 1
      from public.documents as document
     where document.organization_id = v_organization_id
       and document.shipment_id = p_shipment_id
       and document.extraction_review_status = 'approved'
       and document.approved_at is not null
  ) then
    raise exception using errcode = '55000', message = 'A tracking link requires an approved source document.';
  end if;

  insert into public.public_tracking_links (
    organization_id, shipment_id, token_hash, expires_at, created_by
  ) values (
    v_organization_id,
    p_shipment_id,
    p_token_hash,
    coalesce(least(p_expires_at, now() + interval '30 days'), now() + interval '30 days'),
    v_user_id
  )
  returning id into v_link_id;

  return v_link_id;
end;
$function$;

revoke all on function public.register_public_shipment_tracking_link(uuid, text, timestamptz) from public, anon;
grant execute on function public.register_public_shipment_tracking_link(uuid, text, timestamptz) to authenticated;

create or replace function public.get_public_shipment_tracking(raw_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_token_hash text;
  v_result jsonb;
begin
  if raw_token is null or length(raw_token) < 32 or length(raw_token) > 256
    or raw_token !~ '^[A-Za-z0-9_-]+$' then
    return null;
  end if;

  v_token_hash := encode(sha256(convert_to(raw_token, 'UTF8')), 'hex');

  select jsonb_build_object(
    'tracking_reference',
      coalesce(
        shipment.reference,
        shipment.tracking_number,
        shipment.bill_of_lading_number,
        shipment.air_waybill_number
      ),
    'status', shipment.status::text,
    'origin_port', shipment.origin_port,
    'destination_port', shipment.destination_port,
    'carrier', shipment.carrier,
    'container_numbers', shipment.container_numbers,
    'milestones',
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'event', safe_events.event_label,
            'location', safe_events.location,
            'occurred_at', safe_events.occurred_at
          )
          order by safe_events.occurred_at asc
        )
        from (
          select
            'Document verified'::text as event_label,
            null::text as location,
            max(document.approved_at) as occurred_at
          from public.documents as document
          where document.organization_id = shipment.organization_id
            and document.shipment_id = shipment.id
            and document.extraction_review_status = 'approved'
            and document.approved_at is not null
          having count(*) > 0

          union all

          select
            case event.event_code
              when 'departed_origin' then 'Departed origin'
              when 'in_transit' then 'In transit'
              when 'arrived_at_port' then 'Arrived at port'
              when 'customs_cleared' then 'Customs cleared'
              when 'delivered' then 'Delivered'
              else null
            end as event_label,
            pg_catalog.left(coalesce(event.location, ''), 120) as location,
            event.occurred_at
          from public.tracking_events as event
          where event.organization_id = shipment.organization_id
            and event.shipment_id = shipment.id
            and event.event_code in (
              'departed_origin',
              'in_transit',
              'arrived_at_port',
              'customs_cleared',
              'delivered'
            )
        ) as safe_events
        where safe_events.event_label is not null
      ), '[]'::jsonb),
    'updated_at', shipment.updated_at
  )
    into v_result
    from public.public_tracking_links as link
    join public.shipments as shipment
      on shipment.organization_id = link.organization_id
     and shipment.id = link.shipment_id
   where link.token_hash = v_token_hash
     and link.expires_at > now()
     and link.revoked_at is null
     and exists (
       select 1
         from public.documents as document
        where document.organization_id = shipment.organization_id
          and document.shipment_id = shipment.id
          and document.extraction_review_status = 'approved'
     );

  return v_result;
end;
$function$;

revoke all on function public.get_public_shipment_tracking(text) from public;
grant execute on function public.get_public_shipment_tracking(text) to anon, authenticated;

revoke all on function public.get_kyrqen_public_tracking(text) from public, anon, authenticated;
revoke all on function public.register_kyrqen_tracking_token(uuid, text) from public, anon, authenticated;

-- The new public tracking RPC is the only anonymous path to shipment status.
alter table public.public_tracking_links enable row level security;
alter table public.public_tracking_links force row level security;
revoke all on public.public_tracking_links from public, anon, authenticated;

alter table public.document_extractions enable row level security;
alter table public.document_extractions force row level security;
revoke all on public.document_extractions from public, anon, authenticated;
grant select on public.document_extractions to authenticated;

alter table public.shipment_documents enable row level security;
alter table public.shipment_documents force row level security;
revoke all on public.shipment_documents from public, anon, authenticated;
grant select on public.shipment_documents to authenticated;

drop policy if exists document_extractions_v7_select on public.document_extractions;
create policy document_extractions_v7_select
  on public.document_extractions
  for select to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists shipment_documents_v7_select on public.shipment_documents;
create policy shipment_documents_v7_select
  on public.shipment_documents
  for select to authenticated
  using (public.is_org_member(organization_id));

alter table public.reconciliation_findings enable row level security;
alter table public.reconciliation_findings force row level security;
revoke all on public.reconciliation_findings from public, anon;
grant select, insert, update on public.reconciliation_findings to authenticated;

drop policy if exists reconciliation_findings_v7_select on public.reconciliation_findings;
create policy reconciliation_findings_v7_select
  on public.reconciliation_findings
  for select to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists reconciliation_findings_v7_insert on public.reconciliation_findings;
create policy reconciliation_findings_v7_insert
  on public.reconciliation_findings
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.has_org_role(organization_id, array['owner', 'admin', 'ops', 'operator', 'auditor'])
  );

drop policy if exists reconciliation_findings_v7_update on public.reconciliation_findings;
create policy reconciliation_findings_v7_update
  on public.reconciliation_findings
  for update to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'ops', 'operator', 'auditor']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'ops', 'operator', 'auditor']));

-- Authenticated clients may append only the document extraction event emitted by
-- the intake route. Approval, membership, billing and other audit entries are
-- written by narrow SECURITY DEFINER transactions.
drop policy if exists audit_logs_v7_insert_scope on public.audit_logs;
create policy audit_logs_v7_insert_scope
  on public.audit_logs as restrictive
  for insert to authenticated
  with check (
    actor_id = auth.uid()
    and action = 'document.extracted'
    and entity_type = 'document'
    and entity_id is not null
    and public.is_org_member(organization_id)
    and exists (
      select 1
        from public.documents as document
       where document.id = audit_logs.entity_id
         and document.organization_id = audit_logs.organization_id
    )
  );

drop policy if exists audit_logs_v7_auditor_select on public.audit_logs;
create policy audit_logs_v7_auditor_select
  on public.audit_logs
  for select to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'auditor']));

-- Force RLS and install restrictive tenant boundaries on every existing and new
-- organization-owned table. Existing permissive policies still enforce row-specific
-- ownership and workflow rules; these restrictive policies are an additional gate.
do $v7$
declare
  v_table record;
begin
  for v_table in
    select cls.relname
      from pg_class as cls
      join pg_namespace as ns on ns.oid = cls.relnamespace
     where ns.nspname = 'public'
       and cls.relkind in ('r', 'p')
       and cls.relname <> 'organizations'
       and exists (
         select 1
           from information_schema.columns as col
          where col.table_schema = 'public'
            and col.table_name = cls.relname
            and col.column_name = 'organization_id'
       )
  loop
    execute format('alter table public.%I enable row level security', v_table.relname);
    execute format('alter table public.%I force row level security', v_table.relname);
    execute format('revoke all on table public.%I from anon', v_table.relname);

    execute format('drop policy if exists v7_tenant_select on public.%I', v_table.relname);
    execute format(
      'create policy v7_tenant_select on public.%I as restrictive for select to authenticated using (public.is_org_member(organization_id))',
      v_table.relname
    );

    execute format('drop policy if exists v7_tenant_insert on public.%I', v_table.relname);
    execute format(
      'create policy v7_tenant_insert on public.%I as restrictive for insert to authenticated with check (public.is_org_member(organization_id))',
      v_table.relname
    );

    execute format('drop policy if exists v7_tenant_update on public.%I', v_table.relname);
    execute format(
      'create policy v7_tenant_update on public.%I as restrictive for update to authenticated using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id))',
      v_table.relname
    );

    execute format('drop policy if exists v7_tenant_delete on public.%I', v_table.relname);
    execute format(
      'create policy v7_tenant_delete on public.%I as restrictive for delete to authenticated using (public.has_org_role(organization_id, array[''owner'', ''admin'']))',
      v_table.relname
    );
  end loop;
end;
$v7$;

alter table public.organizations enable row level security;
alter table public.organizations force row level security;
revoke all on table public.organizations from anon;

drop policy if exists v7_organizations_select on public.organizations;
create policy v7_organizations_select
  on public.organizations as restrictive
  for select to authenticated
  using (created_by = auth.uid() or public.is_org_member(id));

drop policy if exists v7_organizations_insert on public.organizations;
create policy v7_organizations_insert
  on public.organizations as restrictive
  for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists v7_organizations_update on public.organizations;
create policy v7_organizations_update
  on public.organizations as restrictive
  for update to authenticated
  using (public.has_org_role(id, array['owner', 'admin']))
  with check (public.has_org_role(id, array['owner', 'admin']));

drop policy if exists v7_organizations_delete on public.organizations;
create policy v7_organizations_delete
  on public.organizations as restrictive
  for delete to authenticated
  using (public.has_org_role(id, array['owner', 'admin']));

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'freight-documents',
  'freight-documents',
  false,
  15728640,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']::text[]
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets
   set public = false,
       file_size_limit = 15728640,
       allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']::text[]
 where id = 'shipment-documents';

drop policy if exists counterparty_intake_guest_upload_select on storage.objects;
drop policy if exists counterparty_intake_guest_upload_delete on storage.objects;

drop policy if exists v7_freight_documents_select on storage.objects;
create policy v7_freight_documents_select
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.is_org_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

drop policy if exists v7_freight_documents_insert on storage.objects;
create policy v7_freight_documents_insert
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.has_org_role(((storage.foldername(name))[1])::uuid, array['owner', 'admin', 'ops', 'operator'])
      else false
    end
  );

drop policy if exists v7_freight_documents_update on storage.objects;
create policy v7_freight_documents_update
  on storage.objects
  for update to authenticated
  using (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.has_org_role(((storage.foldername(name))[1])::uuid, array['owner', 'admin', 'ops', 'operator'])
      else false
    end
  )
  with check (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.has_org_role(((storage.foldername(name))[1])::uuid, array['owner', 'admin', 'ops', 'operator'])
      else false
    end
  );

drop policy if exists v7_freight_documents_delete on storage.objects;
create policy v7_freight_documents_delete
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'freight-documents'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.has_org_role(((storage.foldername(name))[1])::uuid, array['owner', 'admin'])
      else false
    end
  );


-- Remove default PUBLIC execution from SECURITY DEFINER functions in the
-- exposed public schema. Explicit application grants and the single anonymous
-- tracking lookup are then retained.
do $v7$
declare
  v_function record;
begin
  for v_function in
    select procedure.oid::regprocedure as signature
      from pg_proc as procedure
      join pg_namespace as namespace on namespace.oid = procedure.pronamespace
     where namespace.nspname = 'public'
       and procedure.prosecdef
  loop
    execute format('revoke execute on function %s from public, anon', v_function.signature);
  end loop;
end;
$v7$;

grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.has_org_role(uuid, text[]) to authenticated;
grant execute on function public.consume_document_extraction_rate_limit(uuid) to authenticated;
grant execute on function public.approve_document_to_shipment(uuid) to authenticated;
grant execute on function public.register_public_shipment_tracking_link(uuid, text, timestamptz) to authenticated;
grant execute on function public.get_public_shipment_tracking(text) to anon, authenticated;
grant execute on function public.reject_kyrqen_document(uuid) to authenticated;
grant execute on function public.begin_kyrqen_document_retry(uuid, uuid) to authenticated;
grant execute on function public.finalize_kyrqen_document(uuid, uuid, text, text, jsonb, jsonb, text, text[], text) to authenticated;
grant execute on function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[]) to authenticated;

commit;
