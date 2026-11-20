-- Kyrqen document extraction finalization without broad table UPDATE access.
-- The authenticated client can persist draft extraction data only through this
-- tenant-checked function. Shipment links and approval stamps remain protected
-- by the separate transactional review function.

begin;

create or replace function public.finalize_kyrqen_document(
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
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_document public.documents%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null or p_organization_id is null then
    raise exception using errcode = '22023', message = 'Document and organization identifiers are required.';
  end if;

  if not private.is_org_member(
    p_organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to finalize this document.';
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.id = p_document_id
     and d.organization_id = p_organization_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found in this organization.';
  end if;

  if v_document.uploaded_by is distinct from v_user_id then
    raise exception using errcode = '42501', message = 'Only the uploading user can finalize this extraction.';
  end if;

  if v_document.processing_status <> 'processing'::public.document_status then
    raise exception using errcode = '55000', message = 'The document is no longer in the processing state.';
  end if;

  if v_document.shipment_id is not null
     or v_document.extraction_review_status <> 'pending' then
    raise exception using errcode = '55000', message = 'A reviewed or shipment-linked document cannot be finalized as a draft.';
  end if;

  -- Failure status is also recorded through this guarded function because the
  -- authenticated Data API role intentionally lacks table-wide UPDATE access.
  if p_processing_status = 'failed' then
    update public.documents
       set processing_status = 'failed'::public.document_status,
           processing_error = pg_catalog.left(
             coalesce(nullif(p_processing_error, ''), 'Extraction failed. The original file is retained for review.'),
             1000
           )
     where id = p_document_id
       and organization_id = p_organization_id
       and processing_status = 'processing'::public.document_status
       and shipment_id is null
       and extraction_review_status = 'pending';

    if not found then
      raise exception using errcode = '55000', message = 'Document processing state changed before failure could be recorded.';
    end if;

    return pg_catalog.jsonb_build_object(
      'document_id', p_document_id,
      'processing_status', 'failed'
    );
  end if;

  if coalesce(p_processing_status, '') not in ('processed', 'needs_review') then
    raise exception using errcode = '22023', message = 'Unsupported document processing status.';
  end if;

  if coalesce(p_document_type, '') not in (
    'bill_of_lading', 'commercial_invoice', 'packing_list',
    'customs_declaration', 'other', 'unknown'
  ) then
    raise exception using errcode = '22023', message = 'Unsupported document type.';
  end if;

  if coalesce(p_extraction_provider, '') not in (
    'groq_api', 'openrouter_api', 'cloudflare_workers_ai', 'deterministic_pdf_text'
  ) then
    raise exception using errcode = '22023', message = 'Unsupported extraction provider.';
  end if;

  if pg_catalog.jsonb_typeof(p_extracted_data) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Extracted document data must be a JSON object.';
  end if;

  if pg_catalog.jsonb_typeof(p_field_evidence) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Field evidence must be a JSON object.';
  end if;

  update public.documents
     set document_type = p_document_type::public.document_type,
         processing_status = p_processing_status::public.document_status,
         extracted_data = p_extracted_data,
         field_evidence = p_field_evidence,
         extraction_provider = p_extraction_provider,
         missing_fields = coalesce(p_missing_fields, array[]::text[]),
         processing_error = nullif(pg_catalog.left(p_processing_error, 1000), '')
   where id = p_document_id
     and organization_id = p_organization_id
     and processing_status = 'processing'::public.document_status
     and shipment_id is null
     and extraction_review_status = 'pending';

  if not found then
    raise exception using errcode = '55000', message = 'Document processing state changed before finalization completed.';
  end if;

  return pg_catalog.jsonb_build_object(
    'document_id', p_document_id,
    'processing_status', p_processing_status,
    'document_type', p_document_type
  );
end;
$function$;

revoke all on function public.finalize_kyrqen_document(
  uuid, uuid, text, text, jsonb, jsonb, text, text[], text
) from public, anon;

grant execute on function public.finalize_kyrqen_document(
  uuid, uuid, text, text, jsonb, jsonb, text, text[], text
) to authenticated;

comment on function public.finalize_kyrqen_document(
  uuid, uuid, text, text, jsonb, jsonb, text, text[], text
) is
'Tenant-checked SECURITY DEFINER path that persists extraction drafts without granting authenticated users unrestricted UPDATE access to documents or approval fields.';

commit;
