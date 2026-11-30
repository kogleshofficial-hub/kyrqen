begin;

-- Move callable SECURITY DEFINER implementations out of the exposed PostgREST
-- schema. The private functions retain their existing authorization, tenant,
-- uploader, state-transition, and audit checks. Public SQL SECURITY INVOKER
-- wrappers preserve the RPC names and parameter names used by the application.
--
-- The private schema is intentionally excluded from Supabase's exposed API
-- schemas (see supabase/config.toml). These wrappers do not grant new business
-- permissions; each implementation still validates auth.uid() and membership.

do $preflight$
begin
  if to_regprocedure('public.begin_kyrqen_document_retry(uuid,uuid)') is null
     or to_regprocedure('public.finalize_kyrqen_document(uuid,uuid,text,text,jsonb,jsonb,text,text[],text)') is null
     or to_regprocedure('public.get_kyrqen_public_tracking(text)') is null
     or to_regprocedure('public.register_kyrqen_tracking_token(uuid,text)') is null
     or to_regprocedure('public.update_kyrqen_document_draft(uuid,text,jsonb,jsonb,text[])') is null then
    raise exception 'Expected Kyrqen RPC function is missing; refusing to change the security boundary.';
  end if;

  if to_regprocedure('private.begin_kyrqen_document_retry_impl(uuid,uuid)') is not null
     or to_regprocedure('private.finalize_kyrqen_document_impl(uuid,uuid,text,text,jsonb,jsonb,text,text[],text)') is not null
     or to_regprocedure('private.get_kyrqen_public_tracking_impl(text)') is not null
     or to_regprocedure('private.register_kyrqen_tracking_token_impl(uuid,text)') is not null
     or to_regprocedure('private.update_kyrqen_document_draft_impl(uuid,text,jsonb,jsonb,text[])') is not null then
    raise exception 'A Kyrqen private RPC implementation already exists; refusing to overwrite it.';
  end if;
end;
$preflight$;

alter function public.begin_kyrqen_document_retry(uuid, uuid) set schema private;
alter function private.begin_kyrqen_document_retry(uuid, uuid) rename to begin_kyrqen_document_retry_impl;

alter function public.finalize_kyrqen_document(uuid, uuid, text, text, jsonb, jsonb, text, text[], text) set schema private;
alter function private.finalize_kyrqen_document(uuid, uuid, text, text, jsonb, jsonb, text, text[], text) rename to finalize_kyrqen_document_impl;

alter function public.get_kyrqen_public_tracking(text) set schema private;
alter function private.get_kyrqen_public_tracking(text) rename to get_kyrqen_public_tracking_impl;

alter function public.register_kyrqen_tracking_token(uuid, text) set schema private;
alter function private.register_kyrqen_tracking_token(uuid, text) rename to register_kyrqen_tracking_token_impl;

alter function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[]) set schema private;
alter function private.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[]) rename to update_kyrqen_document_draft_impl;

-- A caller must be able to execute the private implementation because the
-- public wrapper is SECURITY INVOKER. Each private implementation remains
-- SECURITY DEFINER with an empty search_path and its own auth/tenant checks.
grant usage on schema private to anon, authenticated, service_role;

revoke all on function private.begin_kyrqen_document_retry_impl(uuid, uuid) from public, anon, authenticated;
grant execute on function private.begin_kyrqen_document_retry_impl(uuid, uuid) to authenticated, service_role;

revoke all on function private.finalize_kyrqen_document_impl(uuid, uuid, text, text, jsonb, jsonb, text, text[], text) from public, anon, authenticated;
grant execute on function private.finalize_kyrqen_document_impl(uuid, uuid, text, text, jsonb, jsonb, text, text[], text) to authenticated, service_role;

revoke all on function private.get_kyrqen_public_tracking_impl(text) from public, anon, authenticated;
grant execute on function private.get_kyrqen_public_tracking_impl(text) to anon, authenticated, service_role;

revoke all on function private.register_kyrqen_tracking_token_impl(uuid, text) from public, anon, authenticated;
grant execute on function private.register_kyrqen_tracking_token_impl(uuid, text) to authenticated, service_role;

revoke all on function private.update_kyrqen_document_draft_impl(uuid, text, jsonb, jsonb, text[]) from public, anon, authenticated;
grant execute on function private.update_kyrqen_document_draft_impl(uuid, text, jsonb, jsonb, text[]) to authenticated, service_role;

-- Retry remains limited to signed-in workspace operators and the original uploader.
create function public.begin_kyrqen_document_retry(
  p_document_id uuid,
  p_organization_id uuid
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.begin_kyrqen_document_retry_impl(p_document_id, p_organization_id);
$function$;

-- Extraction finalization remains a draft-only state transition. The private
-- implementation rejects foreign-tenant documents, wrong uploaders, approved
-- records, and shipment-linked records.
create function public.finalize_kyrqen_document(
  p_document_id uuid,
  p_organization_id uuid,
  p_document_type text,
  p_processing_status text,
  p_extracted_data jsonb,
  p_field_evidence jsonb,
  p_extraction_provider text,
  p_missing_fields text[],
  p_processing_error text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.finalize_kyrqen_document_impl(
    p_document_id,
    p_organization_id,
    p_document_type,
    p_processing_status,
    p_extracted_data,
    p_field_evidence,
    p_extraction_provider,
    p_missing_fields,
    p_processing_error
  );
$function$;

-- Public tracking deliberately remains anonymously callable using a high-entropy
-- token hash. The private implementation returns only the pre-existing allowlist
-- of shipment metadata and safe tracking events.
create function public.get_kyrqen_public_tracking(p_token_hash text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select private.get_kyrqen_public_tracking_impl(p_token_hash);
$function$;

-- Tracking token registration remains an authenticated, approved-shipment action.
create function public.register_kyrqen_tracking_token(
  p_shipment_id uuid,
  p_token_hash text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.register_kyrqen_tracking_token_impl(p_shipment_id, p_token_hash);
$function$;

-- Draft correction remains an operator-only action with an append-only audit event.
create function public.update_kyrqen_document_draft(
  p_document_id uuid,
  p_document_type text,
  p_extracted_data jsonb,
  p_field_evidence jsonb,
  p_missing_fields text[]
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.update_kyrqen_document_draft_impl(
    p_document_id,
    p_document_type,
    p_extracted_data,
    p_field_evidence,
    p_missing_fields
  );
$function$;

revoke all on function public.begin_kyrqen_document_retry(uuid, uuid) from public, anon;
grant execute on function public.begin_kyrqen_document_retry(uuid, uuid) to authenticated, service_role;

revoke all on function public.finalize_kyrqen_document(uuid, uuid, text, text, jsonb, jsonb, text, text[], text) from public, anon;
grant execute on function public.finalize_kyrqen_document(uuid, uuid, text, text, jsonb, jsonb, text, text[], text) to authenticated, service_role;

revoke all on function public.get_kyrqen_public_tracking(text) from public;
grant execute on function public.get_kyrqen_public_tracking(text) to anon, authenticated, service_role;

revoke all on function public.register_kyrqen_tracking_token(uuid, text) from public, anon;
grant execute on function public.register_kyrqen_tracking_token(uuid, text) to authenticated, service_role;

revoke all on function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[]) from public, anon;
grant execute on function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[]) to authenticated, service_role;

comment on function public.begin_kyrqen_document_retry(uuid, uuid)
  is 'SECURITY INVOKER API wrapper; implementation is isolated in private schema and enforces uploader and organization membership.';
comment on function public.finalize_kyrqen_document(uuid, uuid, text, text, jsonb, jsonb, text, text[], text)
  is 'SECURITY INVOKER API wrapper; extraction remains an unverified draft and cannot create or approve shipments.';
comment on function public.get_kyrqen_public_tracking(text)
  is 'SECURITY INVOKER API wrapper for token-scoped customer tracking; private implementation returns a restricted metadata allowlist.';
comment on function public.register_kyrqen_tracking_token(uuid, text)
  is 'SECURITY INVOKER API wrapper; private implementation requires an authenticated operator and an approved source document.';
comment on function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[])
  is 'SECURITY INVOKER API wrapper; private implementation validates pending draft state and appends an audit event.';

commit;
