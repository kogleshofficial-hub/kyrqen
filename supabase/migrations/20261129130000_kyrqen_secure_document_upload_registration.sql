-- Secure, workspace-scoped registration for authenticated PDF uploads.
-- Keep direct INSERT privileges on public.documents restricted. The upload route
-- first stores the source object in the private bucket, then calls this RPC.
-- Final extraction writes still pass through finalize_kyrqen_document.

begin;

create or replace function private.register_kyrqen_document_upload_impl(
  p_document_id uuid,
  p_organization_id uuid,
  p_file_name text,
  p_content_type text,
  p_file_size bigint,
  p_sha256 text,
  p_storage_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_existing_document_id uuid;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null or p_organization_id is null then
    raise exception using errcode = '22023', message = 'Document and organization identifiers are required.';
  end if;

  if not private.is_org_member(
    p_organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to upload to this organization.';
  end if;

  if p_file_name is null
     or pg_catalog.length(p_file_name) not between 1 and 150
     or p_file_name !~ '^[A-Za-z0-9._-]+$'
     or pg_catalog.right(pg_catalog.lower(p_file_name), 4) <> '.pdf'
     or p_file_name in ('.', '..') then
    raise exception using errcode = '22023', message = 'The PDF file name is invalid.';
  end if;

  if p_content_type is distinct from 'application/pdf' then
    raise exception using errcode = '22023', message = 'Only PDF documents are accepted.';
  end if;

  if p_file_size is null or p_file_size < 1 or p_file_size > 4194304 then
    raise exception using errcode = '22023', message = 'The PDF must be between 1 byte and 4 MiB.';
  end if;

  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'A valid SHA-256 fingerprint is required.';
  end if;

  if p_storage_path is distinct from (
    p_organization_id::text || '/' || p_document_id::text || '/' || p_file_name
  ) then
    raise exception using errcode = '22023', message = 'The private storage path does not match this document registration.';
  end if;

  -- Serialize same-workspace registrations for this fingerprint so concurrent
  -- requests cannot both pass the duplicate check.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_organization_id::text),
    pg_catalog.hashtext(p_sha256)
  );

  select d.id
    into v_existing_document_id
    from public.documents as d
   where d.organization_id = p_organization_id
     and d.sha256 = p_sha256
   order by d.created_at asc
   limit 1;

  if found then
    raise exception using
      errcode = '23505',
      message = 'DUPLICATE_DOCUMENT_HASH',
      detail = 'This exact source file is already registered in this organization.';
  end if;

  insert into public.documents (
    id,
    organization_id,
    document_type,
    processing_status,
    file_name,
    content_type,
    file_size,
    sha256,
    storage_path,
    uploaded_by
  ) values (
    p_document_id,
    p_organization_id,
    'unknown'::public.document_type,
    'processing'::public.document_status,
    p_file_name,
    p_content_type,
    p_file_size,
    p_sha256,
    p_storage_path,
    v_actor
  );

  return pg_catalog.jsonb_build_object(
    'success', true,
    'document_id', p_document_id,
    'processing_status', 'processing'
  );
end;
$function$;

revoke all on function private.register_kyrqen_document_upload_impl(uuid, uuid, text, text, bigint, text, text)
  from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.register_kyrqen_document_upload_impl(uuid, uuid, text, text, bigint, text, text)
  to authenticated;

create or replace function public.register_kyrqen_document_upload(
  p_document_id uuid,
  p_organization_id uuid,
  p_file_name text,
  p_content_type text,
  p_file_size bigint,
  p_sha256 text,
  p_storage_path text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.register_kyrqen_document_upload_impl(
    p_document_id,
    p_organization_id,
    p_file_name,
    p_content_type,
    p_file_size,
    p_sha256,
    p_storage_path
  );
$function$;

revoke all on function public.register_kyrqen_document_upload(uuid, uuid, text, text, bigint, text, text)
  from public, anon;
grant execute on function public.register_kyrqen_document_upload(uuid, uuid, text, text, bigint, text, text)
  to authenticated;

commit;
