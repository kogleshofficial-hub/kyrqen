begin;

create table if not exists public.counterparty_intake_tokens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  token_hash char(64) not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label text not null check (length(btrim(label)) between 2 and 120),
  recipient_email text,
  max_files integer not null default 5 check (max_files between 1 and 20),
  max_total_bytes bigint not null default 20971520 check (max_total_bytes between 1 and 83886080),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint counterparty_intake_tokens_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id) on delete cascade,
  constraint counterparty_intake_tokens_org_id_key unique (organization_id, id),
  constraint counterparty_intake_tokens_expiry_check check (expires_at > created_at),
  constraint counterparty_intake_tokens_recipient_check
    check (recipient_email is null or (
      length(recipient_email) between 3 and 254
      and recipient_email ~* '^[A-Z0-9._+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
    ))
);

create index if not exists idx_counterparty_intake_tokens_org_shipment_created
  on public.counterparty_intake_tokens(organization_id, shipment_id, created_at desc);
create index if not exists idx_counterparty_intake_tokens_expiry
  on public.counterparty_intake_tokens(expires_at) where revoked_at is null;

create table if not exists public.counterparty_intake_uploads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  token_id uuid not null,
  storage_path text not null unique,
  file_name text not null check (length(file_name) between 1 and 150),
  content_type text not null check (content_type = 'application/pdf'),
  file_size bigint not null check (file_size between 1 and 4194304),
  contributor_name text,
  contributor_email text,
  contributor_note text,
  status text not null default 'reserved' check (status in ('reserved', 'uploaded', 'failed')),
  document_id uuid unique,
  sha256 char(64) check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  completed_at timestamptz,
  constraint counterparty_intake_uploads_token_org_fk
    foreign key (organization_id, token_id)
    references public.counterparty_intake_tokens(organization_id, id) on delete restrict,
  constraint counterparty_intake_uploads_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id) on delete cascade,
  constraint counterparty_intake_uploads_document_org_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id) on delete set null (document_id),
  constraint counterparty_intake_uploads_decision_state_check check (
    (status = 'uploaded' and document_id is not null and sha256 is not null and completed_at is not null)
    or (status in ('reserved', 'failed') and document_id is null and completed_at is null)
  )
);

create index if not exists idx_counterparty_intake_uploads_org_shipment_created
  on public.counterparty_intake_uploads(organization_id, shipment_id, created_at desc);
create index if not exists idx_counterparty_intake_uploads_token_status
  on public.counterparty_intake_uploads(token_id, status, created_at desc);

alter table public.counterparty_intake_tokens enable row level security;
alter table public.counterparty_intake_uploads enable row level security;

drop policy if exists counterparty_intake_tokens_select on public.counterparty_intake_tokens;
create policy counterparty_intake_tokens_select
  on public.counterparty_intake_tokens for select to authenticated
  using (private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[]));

drop policy if exists counterparty_intake_uploads_select on public.counterparty_intake_uploads;
create policy counterparty_intake_uploads_select
  on public.counterparty_intake_uploads for select to authenticated
  using (private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[]));

revoke all on public.counterparty_intake_tokens, public.counterparty_intake_uploads from public, anon, authenticated;
grant select (
  id, organization_id, shipment_id, label, recipient_email, max_files,
  max_total_bytes, created_by, created_at, expires_at, revoked_at
) on public.counterparty_intake_tokens to authenticated;
grant select on public.counterparty_intake_uploads to authenticated;

alter table public.inbound_email_events
  add column if not exists matched_shipment_id uuid,
  add column if not exists match_status text not null default 'unmatched';

do $constraints$
begin
  if not exists (select 1 from pg_constraint where conname = 'inbound_email_events_match_status_check') then
    alter table public.inbound_email_events
      add constraint inbound_email_events_match_status_check
      check (match_status in ('matched', 'unmatched', 'ambiguous'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'inbound_email_events_matched_shipment_org_fk') then
    alter table public.inbound_email_events
      add constraint inbound_email_events_matched_shipment_org_fk
      foreign key (organization_id, matched_shipment_id)
      references public.shipments(organization_id, id)
      on delete set null (matched_shipment_id);
  end if;
end
$constraints$;

create index if not exists idx_inbound_email_events_org_match_received
  on public.inbound_email_events(organization_id, match_status, received_at desc);

create table if not exists public.inbound_email_attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  email_event_id uuid not null,
  provider_attachment_id text not null,
  file_name text not null check (length(file_name) between 1 and 150),
  content_type text not null check (content_type = 'application/pdf'),
  file_size bigint not null check (file_size between 1 and 4194304),
  storage_path text not null unique,
  sha256 char(64) not null check (sha256 ~ '^[0-9a-f]{64}$'),
  document_id uuid unique,
  status text not null check (status in ('stored', 'failed')),
  created_at timestamptz not null default now(),
  constraint inbound_email_attachments_event_org_fk
    foreign key (organization_id, email_event_id)
    references public.inbound_email_events(organization_id, id) on delete cascade,
  constraint inbound_email_attachments_document_org_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id) on delete set null (document_id),
  unique (email_event_id, provider_attachment_id)
);

create index if not exists idx_inbound_email_attachments_org_event
  on public.inbound_email_attachments(organization_id, email_event_id, created_at);

alter table public.inbound_email_attachments enable row level security;
drop policy if exists inbound_email_attachments_select on public.inbound_email_attachments;
create policy inbound_email_attachments_select
  on public.inbound_email_attachments for select to authenticated
  using (private.is_org_member(organization_id, array['owner', 'admin']::public.organization_role[]));

revoke all on public.inbound_email_attachments from public, anon, authenticated;
grant select on public.inbound_email_attachments to authenticated;

create or replace function private.is_counterparty_intake_storage_path_allowed(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
      from public.counterparty_intake_uploads as u
      join public.counterparty_intake_tokens as t
        on t.id = u.token_id and t.organization_id = u.organization_id
     where u.storage_path = p_path
       and u.status = 'reserved'
       and u.expires_at > pg_catalog.now()
       and t.revoked_at is null
       and t.expires_at > pg_catalog.now()
  );
$function$;

revoke all on function private.is_counterparty_intake_storage_path_allowed(text) from public, anon, authenticated;
grant execute on function private.is_counterparty_intake_storage_path_allowed(text) to anon;

drop policy if exists counterparty_intake_guest_upload_insert on storage.objects;
create policy counterparty_intake_guest_upload_insert
  on storage.objects for insert to anon
  with check (
    bucket_id = 'shipment-documents'
    and private.is_counterparty_intake_storage_path_allowed(name)
  );

drop policy if exists counterparty_intake_guest_upload_select on storage.objects;
create policy counterparty_intake_guest_upload_select
  on storage.objects for select to anon
  using (
    bucket_id = 'shipment-documents'
    and private.is_counterparty_intake_storage_path_allowed(name)
  );

drop policy if exists counterparty_intake_guest_upload_delete on storage.objects;
create policy counterparty_intake_guest_upload_delete
  on storage.objects for delete to anon
  using (
    bucket_id = 'shipment-documents'
    and private.is_counterparty_intake_storage_path_allowed(name)
  );

grant insert, select, delete on storage.objects to anon;

create or replace function private.create_counterparty_intake_token(
  p_shipment_id uuid,
  p_label text,
  p_recipient_email text,
  p_expires_in_hours integer,
  p_max_files integer,
  p_max_total_bytes bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_shipment public.shipments%rowtype;
  v_token text;
  v_token_hash text;
  v_token_id uuid;
  v_label text := pg_catalog.btrim(coalesce(p_label, ''));
  v_email text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_recipient_email, ''))), '');
  v_expires_at timestamptz;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_shipment_id is null or pg_catalog.length(v_label) not between 2 and 120
     or p_expires_in_hours not between 1 and 720
     or p_max_files not between 1 and 20
     or p_max_total_bytes not between 1 and 83886080 then
    raise exception using errcode = '22023', message = 'The intake link settings are invalid.';
  end if;

  if v_email is not null and (
    pg_catalog.length(v_email) > 254
    or v_email !~* '^[A-Z0-9._+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
  ) then
    raise exception using errcode = '22023', message = 'The recipient email address is invalid.';
  end if;

  select s.* into v_shipment
    from public.shipments as s
   where s.id = p_shipment_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Shipment not found.';
  end if;

  if not private.is_org_member(
    v_shipment.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot create counterparty intake links.';
  end if;

  v_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := pg_catalog.encode(extensions.digest(v_token, 'sha256'), 'hex');
  v_expires_at := pg_catalog.now() + pg_catalog.make_interval(hours => p_expires_in_hours);

  insert into public.counterparty_intake_tokens (
    organization_id, shipment_id, token_hash, label, recipient_email,
    max_files, max_total_bytes, created_by, expires_at
  ) values (
    v_shipment.organization_id, v_shipment.id, v_token_hash, v_label, v_email,
    p_max_files, p_max_total_bytes, v_actor, v_expires_at
  )
  returning id into v_token_id;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_shipment.organization_id, v_actor, 'counterparty_intake_link_created',
    'shipment', v_shipment.id,
    pg_catalog.jsonb_build_object(
      'token_id', v_token_id, 'label', v_label,
      'expires_at', v_expires_at, 'max_files', p_max_files,
      'max_total_bytes', p_max_total_bytes
    )
  );

  return pg_catalog.jsonb_build_object(
    'token_id', v_token_id, 'token', v_token,
    'shipment_id', v_shipment.id, 'shipment_reference', v_shipment.reference,
    'label', v_label, 'expires_at', v_expires_at,
    'max_files', p_max_files, 'max_total_bytes', p_max_total_bytes
  );
end;
$function$;

create or replace function private.get_counterparty_intake_info(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_token public.counterparty_intake_tokens%rowtype;
  v_uploaded integer;
  v_reserved integer;
  v_org_name text;
  v_shipment_reference text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select t.* into v_token
    from public.counterparty_intake_tokens as t
   where t.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex')
   limit 1;

  if not found or v_token.revoked_at is not null or v_token.expires_at <= pg_catalog.now() then
    return null;
  end if;

  select count(*) filter (where u.status = 'uploaded'),
         count(*) filter (where u.status = 'reserved' and u.expires_at > pg_catalog.now())
    into v_uploaded, v_reserved
    from public.counterparty_intake_uploads as u
   where u.token_id = v_token.id;

  select o.name, s.reference into v_org_name, v_shipment_reference
    from public.organizations as o
    join public.shipments as s on s.organization_id = o.id
   where o.id = v_token.organization_id and s.id = v_token.shipment_id;

  return pg_catalog.jsonb_build_object(
    'valid', true,
    'organization_name', v_org_name,
    'shipment_reference', v_shipment_reference,
    'label', v_token.label,
    'expires_at', v_token.expires_at,
    'max_files', v_token.max_files,
    'uploaded_files', v_uploaded,
    'reserved_files', v_reserved,
    'remaining_files', greatest(0, v_token.max_files - v_uploaded - v_reserved),
    'max_file_bytes', 4194304,
    'max_total_bytes', v_token.max_total_bytes
  );
end;
$function$;

create or replace function private.prepare_counterparty_intake_upload(
  p_token text, p_file_name text, p_content_type text, p_file_size bigint,
  p_contributor_name text, p_contributor_email text, p_contributor_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_token public.counterparty_intake_tokens%rowtype;
  v_file_name text;
  v_upload_id uuid;
  v_storage_path text;
  v_used_files integer;
  v_used_bytes bigint;
  v_contributor_name text := nullif(pg_catalog.btrim(coalesce(p_contributor_name, '')), '');
  v_contributor_email text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_contributor_email, ''))), '');
  v_contributor_note text := nullif(pg_catalog.btrim(coalesce(p_contributor_note, '')), '');
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '42501', message = 'This intake link is invalid or expired.';
  end if;

  if p_content_type is distinct from 'application/pdf'
     or p_file_size is null or p_file_size not between 1 and 4194304
     or p_file_name is null or pg_catalog.length(p_file_name) not between 5 and 150
     or p_file_name !~* '\.pdf$' or p_file_name ~ '[/\\]' then
    raise exception using errcode = '22023', message = 'Only PDF files up to 4 MiB are accepted.';
  end if;

  if v_contributor_name is not null and pg_catalog.length(v_contributor_name) > 100 then
    raise exception using errcode = '22023', message = 'Contributor name is too long.';
  end if;
  if v_contributor_email is not null and (
    pg_catalog.length(v_contributor_email) > 254
    or v_contributor_email !~* '^[A-Z0-9._+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
  ) then
    raise exception using errcode = '22023', message = 'Contributor email is invalid.';
  end if;
  if v_contributor_note is not null and pg_catalog.length(v_contributor_note) > 2000 then
    raise exception using errcode = '22023', message = 'Contributor note is too long.';
  end if;

  select t.* into v_token
    from public.counterparty_intake_tokens as t
   where t.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;

  if not found or v_token.revoked_at is not null or v_token.expires_at <= pg_catalog.now() then
    raise exception using errcode = '42501', message = 'This intake link is invalid or expired.';
  end if;

  select count(*), coalesce(sum(u.file_size), 0)
    into v_used_files, v_used_bytes
    from public.counterparty_intake_uploads as u
   where u.token_id = v_token.id
     and (u.status = 'uploaded' or (u.status = 'reserved' and u.expires_at > pg_catalog.now()));

  if v_used_files >= v_token.max_files or v_used_bytes + p_file_size > v_token.max_total_bytes then
    raise exception using errcode = '54000', message = 'This intake link has reached its upload allowance.';
  end if;

  v_file_name := pg_catalog.left(pg_catalog.regexp_replace(p_file_name, '[^A-Za-z0-9._ -]', '_', 'g'), 140);
  v_upload_id := gen_random_uuid();
  v_storage_path := v_token.organization_id::text || '/portal/' || v_token.id::text || '/' || v_upload_id::text || '/' || v_file_name;

  insert into public.counterparty_intake_uploads (
    id, organization_id, shipment_id, token_id, storage_path, file_name,
    content_type, file_size, contributor_name, contributor_email,
    contributor_note, status, expires_at
  ) values (
    v_upload_id, v_token.organization_id, v_token.shipment_id, v_token.id, v_storage_path, v_file_name,
    p_content_type, p_file_size, v_contributor_name, v_contributor_email,
    v_contributor_note, 'reserved',
    least(v_token.expires_at, pg_catalog.now() + interval '30 minutes')
  );

  return pg_catalog.jsonb_build_object(
    'upload_id', v_upload_id, 'storage_path', v_storage_path,
    'file_name', v_file_name, 'file_size', p_file_size,
    'expires_at', least(v_token.expires_at, pg_catalog.now() + interval '30 minutes')
  );
end;
$function$;

create or replace function private.get_counterparty_upload_path(p_token text, p_upload_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_path text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' or p_upload_id is null then
    return null;
  end if;

  select u.storage_path into v_path
    from public.counterparty_intake_uploads as u
    join public.counterparty_intake_tokens as t
      on t.id = u.token_id and t.organization_id = u.organization_id
   where u.id = p_upload_id and u.status = 'reserved'
     and u.expires_at > pg_catalog.now()
     and t.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex')
     and t.revoked_at is null and t.expires_at > pg_catalog.now();

  return v_path;
end;
$function$;

create or replace function private.complete_counterparty_intake_upload(
  p_token text, p_upload_id uuid, p_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_token public.counterparty_intake_tokens%rowtype;
  v_upload public.counterparty_intake_uploads%rowtype;
  v_object storage.objects%rowtype;
  v_document_id uuid;
  v_storage_size bigint;
  v_storage_mime text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$'
     or p_upload_id is null or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Upload completion details are invalid.';
  end if;

  select t.* into v_token
    from public.counterparty_intake_tokens as t
    join public.counterparty_intake_uploads as u
      on u.token_id = t.id and u.organization_id = t.organization_id
   where u.id = p_upload_id
     and t.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update of t;

  if not found or v_token.revoked_at is not null then
    raise exception using errcode = '42501', message = 'This intake link is invalid or revoked.';
  end if;

  select u.* into v_upload
    from public.counterparty_intake_uploads as u
   where u.id = p_upload_id and u.token_id = v_token.id
   for update;

  if v_upload.status = 'uploaded' and v_upload.document_id is not null then
    return pg_catalog.jsonb_build_object('status', 'uploaded', 'document_id', v_upload.document_id, 'upload_id', v_upload.id);
  end if;

  if v_upload.status <> 'reserved' or v_upload.expires_at <= pg_catalog.now() then
    raise exception using errcode = '55000', message = 'This upload reservation has expired.';
  end if;

  select o.* into v_object
    from storage.objects as o
   where o.bucket_id = 'shipment-documents' and o.name = v_upload.storage_path;

  if not found then
    raise exception using errcode = 'P0002', message = 'The uploaded file could not be found.';
  end if;

  v_storage_size := case
    when (v_object.metadata ->> 'size') ~ '^[0-9]+$' then (v_object.metadata ->> 'size')::bigint
    else null
  end;
  v_storage_mime := coalesce(v_object.metadata ->> 'mimetype', '');

  if v_storage_size is distinct from v_upload.file_size or v_storage_mime <> 'application/pdf' then
    raise exception using errcode = '22023', message = 'The stored file does not match the reserved PDF metadata.';
  end if;

  insert into public.documents (
    organization_id, shipment_id, document_type, processing_status,
    file_name, content_type, file_size, sha256, storage_path,
    extracted_data, missing_fields, field_evidence,
    extraction_review_status, uploaded_by
  ) values (
    v_upload.organization_id, v_upload.shipment_id, 'unknown', 'uploaded',
    v_upload.file_name, 'application/pdf', v_upload.file_size, p_sha256, v_upload.storage_path,
    null, array[]::text[], '{}'::jsonb, 'pending', null
  )
  returning id into v_document_id;

  update public.counterparty_intake_uploads
     set status = 'uploaded', document_id = v_document_id,
         sha256 = p_sha256, completed_at = pg_catalog.now()
   where id = v_upload.id;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_upload.organization_id, null, 'counterparty_document_received',
    'shipment', v_upload.shipment_id,
    pg_catalog.jsonb_build_object(
      'document_id', v_document_id, 'upload_id', v_upload.id,
      'token_id', v_token.id, 'file_name', v_upload.file_name,
      'file_size', v_upload.file_size, 'contributor_name', v_upload.contributor_name,
      'contributor_email', v_upload.contributor_email
    )
  );

  return pg_catalog.jsonb_build_object(
    'status', 'uploaded', 'document_id', v_document_id,
    'upload_id', v_upload.id, 'shipment_id', v_upload.shipment_id
  );
end;
$function$;

create or replace function private.reject_counterparty_intake_upload(
  p_token text, p_upload_id uuid, p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_upload public.counterparty_intake_uploads%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '42501', message = 'This intake link is invalid.';
  end if;

  select u.* into v_upload
    from public.counterparty_intake_uploads as u
    join public.counterparty_intake_tokens as t
      on t.id = u.token_id and t.organization_id = u.organization_id
   where u.id = p_upload_id and u.status = 'reserved'
     and t.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update of u;

  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;

  update public.counterparty_intake_uploads
     set status = 'failed',
         contributor_note = case when p_reason is null then contributor_note else pg_catalog.left(pg_catalog.btrim(p_reason), 2000) end
   where id = v_upload.id;

  return pg_catalog.jsonb_build_object('status', 'failed', 'storage_path', v_upload.storage_path);
end;
$function$;

create or replace function private.revoke_counterparty_intake_token(p_token_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_token public.counterparty_intake_tokens%rowtype;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select t.* into v_token from public.counterparty_intake_tokens as t where t.id = p_token_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Intake link not found.';
  end if;

  if not private.is_org_member(
    v_token.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot revoke this intake link.';
  end if;

  update public.counterparty_intake_tokens
     set revoked_at = coalesce(revoked_at, pg_catalog.now())
   where id = v_token.id;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_token.organization_id, v_actor, 'counterparty_intake_link_revoked',
    'shipment', v_token.shipment_id,
    pg_catalog.jsonb_build_object('token_id', v_token.id, 'label', v_token.label)
  );

  return pg_catalog.jsonb_build_object('revoked', true, 'token_id', v_token.id);
end;
$function$;

create or replace function public.create_counterparty_intake_token(
  p_shipment_id uuid, p_label text, p_recipient_email text,
  p_expires_in_hours integer, p_max_files integer, p_max_total_bytes bigint
)
returns jsonb language sql security invoker set search_path = ''
as $function$
  select private.create_counterparty_intake_token(
    p_shipment_id, p_label, p_recipient_email, p_expires_in_hours, p_max_files, p_max_total_bytes
  );
$function$;

create or replace function public.get_counterparty_intake_info(p_token text)
returns jsonb language sql security invoker set search_path = ''
as $function$
  select private.get_counterparty_intake_info(p_token);
$function$;

create or replace function public.prepare_counterparty_intake_upload(
  p_token text, p_file_name text, p_content_type text, p_file_size bigint,
  p_contributor_name text, p_contributor_email text, p_contributor_note text
)
returns jsonb language sql security invoker set search_path = ''
as $function$
  select private.prepare_counterparty_intake_upload(
    p_token, p_file_name, p_content_type, p_file_size,
    p_contributor_name, p_contributor_email, p_contributor_note
  );
$function$;

create or replace function public.get_counterparty_upload_path(p_token text, p_upload_id uuid)
returns text language sql security invoker set search_path = ''
as $function$
  select private.get_counterparty_upload_path(p_token, p_upload_id);
$function$;

create or replace function public.complete_counterparty_intake_upload(p_token text, p_upload_id uuid, p_sha256 text)
returns jsonb language sql security invoker set search_path = ''
as $function$
  select private.complete_counterparty_intake_upload(p_token, p_upload_id, p_sha256);
$function$;

create or replace function public.reject_counterparty_intake_upload(p_token text, p_upload_id uuid, p_reason text)
returns jsonb language sql security invoker set search_path = ''
as $function$
  select private.reject_counterparty_intake_upload(p_token, p_upload_id, p_reason);
$function$;

create or replace function public.revoke_counterparty_intake_token(p_token_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $function$
  select private.revoke_counterparty_intake_token(p_token_id);
$function$;

revoke all on function private.create_counterparty_intake_token(uuid, text, text, integer, integer, bigint) from public, anon, authenticated;
revoke all on function private.get_counterparty_intake_info(text) from public, anon, authenticated;
revoke all on function private.prepare_counterparty_intake_upload(text, text, text, bigint, text, text, text) from public, anon, authenticated;
revoke all on function private.get_counterparty_upload_path(text, uuid) from public, anon, authenticated;
revoke all on function private.complete_counterparty_intake_upload(text, uuid, text) from public, anon, authenticated;
revoke all on function private.reject_counterparty_intake_upload(text, uuid, text) from public, anon, authenticated;
revoke all on function private.revoke_counterparty_intake_token(uuid) from public, anon, authenticated;

revoke all on function public.create_counterparty_intake_token(uuid, text, text, integer, integer, bigint) from public, anon;
revoke all on function public.get_counterparty_intake_info(text) from public, authenticated;
revoke all on function public.prepare_counterparty_intake_upload(text, text, text, bigint, text, text, text) from public, authenticated;
revoke all on function public.get_counterparty_upload_path(text, uuid) from public, authenticated;
revoke all on function public.complete_counterparty_intake_upload(text, uuid, text) from public, authenticated;
revoke all on function public.reject_counterparty_intake_upload(text, uuid, text) from public, authenticated;
revoke all on function public.revoke_counterparty_intake_token(uuid) from public, anon;

grant usage on schema private to anon, authenticated;
grant execute on function private.is_counterparty_intake_storage_path_allowed(text) to anon;
grant execute on function private.create_counterparty_intake_token(uuid, text, text, integer, integer, bigint) to authenticated;
grant execute on function private.get_counterparty_intake_info(text) to anon, authenticated;
grant execute on function private.prepare_counterparty_intake_upload(text, text, text, bigint, text, text, text) to anon;
grant execute on function private.get_counterparty_upload_path(text, uuid) to anon;
grant execute on function private.complete_counterparty_intake_upload(text, uuid, text) to anon;
grant execute on function private.reject_counterparty_intake_upload(text, uuid, text) to anon;
grant execute on function private.revoke_counterparty_intake_token(uuid) to authenticated;

grant execute on function public.create_counterparty_intake_token(uuid, text, text, integer, integer, bigint) to authenticated;
grant execute on function public.get_counterparty_intake_info(text) to anon, authenticated;
grant execute on function public.prepare_counterparty_intake_upload(text, text, text, bigint, text, text, text) to anon;
grant execute on function public.get_counterparty_upload_path(text, uuid) to anon;
grant execute on function public.complete_counterparty_intake_upload(text, uuid, text) to anon;
grant execute on function public.reject_counterparty_intake_upload(text, uuid, text) to anon;
grant execute on function public.revoke_counterparty_intake_token(uuid) to authenticated;

comment on table public.counterparty_intake_tokens is
  'Hashed, expiring, revocable, shipment-scoped counterparty intake credentials. Raw bearer tokens are returned once and are never stored.';
comment on table public.counterparty_intake_uploads is
  'Reserved and completed source-PDF uploads created through a scoped counterparty intake token.';
comment on table public.inbound_email_attachments is
  'Idempotent attachment ledger for authenticated Postmark and Resend inbound-email events.';

commit;
