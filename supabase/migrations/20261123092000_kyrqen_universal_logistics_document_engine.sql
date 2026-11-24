-- Kyrqen universal logistics document engine.
-- Additive schema and narrowly-scoped RPC changes; the private Storage bucket,
-- SHA-256 fingerprinting, tenant RLS and transactional human review remain in place.

begin;

alter type public.document_type add value if not exists 'consignment_note';
alter type public.document_type add value if not exists 'delivery_order';
alter type public.document_type add value if not exists 'air_waybill';

alter table public.documents
  drop constraint if exists documents_content_type_check;

alter table public.documents
  add constraint documents_content_type_check
  check (content_type = any (array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]::text[]));

alter table public.documents
  drop constraint if exists documents_extraction_provider_check;

alter table public.documents
  add constraint documents_extraction_provider_check
  check (extraction_provider = any (array[
    'groq_api',
    'openrouter_api',
    'cloudflare_workers_ai',
    'deterministic_pdf_text',
    'groq_vision_api',
    'openrouter_vision_api',
    'deterministic_image_review'
  ]::text[]));

update storage.buckets
   set allowed_mime_types = array[
     'application/pdf',
     'image/jpeg',
     'image/png',
     'image/webp'
   ]::text[],
       file_size_limit = 4194304
 where id = 'shipment-documents'
   and public is false;

do $finalize_upgrade$
declare
  v_definition text;
  v_old text := $old$
  if coalesce(p_document_type, '') not in (
    'bill_of_lading', 'commercial_invoice', 'packing_list',
    'customs_declaration', 'other', 'unknown'
  ) then
$old$;
  v_new text := $new$
  if coalesce(p_document_type, '') not in (
    'consignment_note', 'commercial_invoice', 'delivery_order',
    'packing_list', 'bill_of_lading', 'air_waybill',
    'customs_declaration', 'other', 'unknown'
  ) then
$new$;
  v_old_provider text := $old_provider$
  if coalesce(p_extraction_provider, '') not in (
    'groq_api', 'openrouter_api', 'cloudflare_workers_ai', 'deterministic_pdf_text'
  ) then
$old_provider$;
  v_new_provider text := $new_provider$
  if coalesce(p_extraction_provider, '') not in (
    'groq_api', 'openrouter_api', 'cloudflare_workers_ai',
    'deterministic_pdf_text', 'groq_vision_api',
    'openrouter_vision_api', 'deterministic_image_review'
  ) then
$new_provider$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.finalize_kyrqen_document(uuid,uuid,text,text,jsonb,jsonb,text,text[],text)'::regprocedure
  ) into v_definition;

  if v_definition is null then
    raise exception 'Required Kyrqen document finalization function is missing.';
  end if;

  if pg_catalog.strpos(v_definition, v_old) = 0 then
    if pg_catalog.strpos(v_definition, '''consignment_note''') > 0
       and pg_catalog.strpos(v_definition, '''air_waybill''') > 0 then
      return;
    end if;
    raise exception 'Expected document-type allow-list was not found; finalization function was not changed.';
  end if;

  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  if pg_catalog.strpos(v_definition, v_old_provider) > 0 then
    v_definition := pg_catalog.replace(v_definition, v_old_provider, v_new_provider);
  elsif pg_catalog.strpos(v_definition, '''groq_vision_api''') = 0
     or pg_catalog.strpos(v_definition, '''deterministic_image_review''') = 0 then
    raise exception 'Expected extraction-provider allow-list was not found; finalization function was not changed.';
  end if;

  execute v_definition;
end
$finalize_upgrade$;

revoke all on function public.finalize_kyrqen_document(
  uuid, uuid, text, text, jsonb, jsonb, text, text[], text
) from public, anon;

grant execute on function public.finalize_kyrqen_document(
  uuid, uuid, text, text, jsonb, jsonb, text, text[], text
) to authenticated;

do $review_upgrade$
declare
  v_definition text;
  v_old_reference text := $old_reference$
  v_reference := coalesce(
    nullif(pg_catalog.btrim(v_data ->> 'bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'house_bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'booking_reference'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'shipment_reference'), ''),
    v_tracking
  );
$old_reference$;
  v_new_reference text := $new_reference$
  v_reference := coalesce(
    nullif(pg_catalog.btrim(v_data ->> 'primary_reference_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'house_bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'booking_reference'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'shipment_reference'), ''),
    v_tracking
  );
$new_reference$;
  v_old_universal_gate text := $old_universal$
  if v_reference is null and pg_catalog.cardinality(v_container_numbers) = 0 then
    raise exception using errcode = '55000', message = 'A shipment reference or valid container identifier is required before approval.';
  end if;
$old_universal$;
  v_new_universal text := $new_universal$
  if v_reference is null then
    raise exception using errcode = '55000', message = 'A primary document reference is required before approval.';
  end if;

  if nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
     and nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null then
    raise exception using errcode = '55000', message = 'At least one shipper or consignee party is required before approval.';
  end if;
$new_universal$;
  v_old_document_rules text := $old_rules$  if v_document.document_type = 'bill_of_lading' and ($old_rules$;
  v_new_document_rules text := $new_rules$
  if v_document.document_type in ('consignment_note', 'delivery_order') and (
    v_reference is null
    or nullif(pg_catalog.btrim(v_data ->> 'origin_port'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'destination_port'), '') is null
    or not (
      case
        when pg_catalog.jsonb_typeof(v_data -> 'package_count') = 'number'
          then (v_data ->> 'package_count')::numeric >= 0
             and pg_catalog.trunc((v_data ->> 'package_count')::numeric) = (v_data ->> 'package_count')::numeric
        else false
      end
      or
      case
        when pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number'
          then (v_data ->> 'gross_weight')::numeric > 0
        else false
      end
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
  elsif v_document.document_type = 'bill_of_lading' and (
$new_rules$;
  v_old_other_types text := $old_other$
  elsif v_document.document_type not in ('bill_of_lading', 'commercial_invoice', 'packing_list', 'customs_declaration')
    and v_reference is null then
$old_other$;
  v_new_other_types text := $new_other$
  elsif v_document.document_type not in (
    'bill_of_lading', 'commercial_invoice', 'packing_list',
    'customs_declaration', 'consignment_note', 'delivery_order', 'air_waybill'
  ) and v_reference is null then
$new_other$;
  v_old_iso_loop text := $old_iso$
  foreach v_container in array v_container_numbers loop
    if not private.kyrqen_iso6346_valid(v_container) then
      raise exception using errcode = '55000', message = 'A container number failed ISO 6346 check-digit validation.';
    end if;
  end loop;
$old_iso$;
  v_new_iso_loop text := $new_iso$
  -- ISO 6346 check-digit mismatches are surfaced as document-review warnings.
  -- They do not discard the extracted draft or block an otherwise valid approval.
$new_iso$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.review_kyrqen_document(uuid,text)'::regprocedure
  ) into v_definition;

  if v_definition is null then
    raise exception 'Required Kyrqen document review function is missing.';
  end if;

  if pg_catalog.strpos(v_definition, v_old_reference) > 0 then
    v_definition := pg_catalog.replace(v_definition, v_old_reference, v_new_reference);
  elsif pg_catalog.strpos(v_definition, v_new_reference) = 0 then
    raise exception 'Expected shipment reference mapping was not found; review function was not changed.';
  end if;

  if pg_catalog.strpos(v_definition, v_old_universal_gate) > 0 then
    v_definition := pg_catalog.replace(v_definition, v_old_universal_gate, v_new_universal);
  elsif pg_catalog.strpos(v_definition, 'A primary document reference is required before approval.') = 0 then
    raise exception 'Expected universal reference and party gate was not found; review function was not changed.';
  end if;

  if pg_catalog.strpos(v_definition, v_old_document_rules) > 0 then
    v_definition := pg_catalog.replace(v_definition, v_old_document_rules, v_new_document_rules);
  elsif pg_catalog.strpos(v_definition, 'Consignment Note or Delivery Order required fields are incomplete.') = 0 then
    raise exception 'Expected document-specific validation block was not found; review function was not changed.';
  end if;

  if pg_catalog.strpos(v_definition, v_old_other_types) > 0 then
    v_definition := pg_catalog.replace(v_definition, v_old_other_types, v_new_other_types);
  elsif pg_catalog.strpos(v_definition, '''air_waybill''') = 0 then
    raise exception 'Expected fallback document-type allow-list was not found; review function was not changed.';
  end if;

  if pg_catalog.strpos(v_definition, v_old_iso_loop) > 0 then
    v_definition := pg_catalog.replace(v_definition, v_old_iso_loop, v_new_iso_loop);
  elsif pg_catalog.strpos(v_definition, 'ISO 6346 check-digit mismatches are surfaced as document-review warnings.') = 0 then
    raise exception 'Expected ISO 6346 approval check was not found; review function was not changed.';
  end if;

  execute v_definition;
end
$review_upgrade$;

alter function public.review_kyrqen_document(uuid, text) security definer;
alter function public.review_kyrqen_document(uuid, text) set search_path = '';

revoke all on function public.review_kyrqen_document(uuid, text) from public, anon;
grant execute on function public.review_kyrqen_document(uuid, text) to authenticated;

create or replace function public.update_kyrqen_document_draft(
  p_document_id uuid,
  p_document_type text,
  p_extracted_data jsonb,
  p_field_evidence jsonb,
  p_missing_fields text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $update_document$
declare
  v_user_id uuid := (select auth.uid());
  v_document public.documents%rowtype;
  v_processing_status text;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null then
    raise exception using errcode = '22023', message = 'A document identifier is required.';
  end if;

  if not private.is_org_member(
    (select d.organization_id from public.documents as d where d.id = p_document_id),
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to edit this document.';
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if v_document.shipment_id is not null
     or v_document.extraction_review_status <> 'pending'
     or v_document.processing_status not in ('processed'::public.document_status, 'needs_review'::public.document_status) then
    raise exception using errcode = '55000', message = 'Only an unlinked, pending-review extraction draft can be edited.';
  end if;

  if coalesce(p_document_type, '') not in (
    'consignment_note', 'commercial_invoice', 'delivery_order',
    'packing_list', 'bill_of_lading', 'air_waybill',
    'customs_declaration', 'other', 'unknown'
  ) then
    raise exception using errcode = '22023', message = 'Unsupported logistics document type.';
  end if;

  if pg_catalog.jsonb_typeof(p_extracted_data) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_field_evidence) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Extraction data and field evidence must be JSON objects.';
  end if;

  v_processing_status := case
    when pg_catalog.cardinality(coalesce(p_missing_fields, array[]::text[])) = 0 then 'processed'
    else 'needs_review'
  end;

  update public.documents
     set document_type = p_document_type::public.document_type,
         extracted_data = p_extracted_data,
         field_evidence = p_field_evidence,
         missing_fields = coalesce(p_missing_fields, array[]::text[]),
         processing_status = v_processing_status::public.document_status,
         processing_error = null
   where id = p_document_id
     and organization_id = v_document.organization_id
     and shipment_id is null
     and extraction_review_status = 'pending';

  if not found then
    raise exception using errcode = '55000', message = 'Document changed while its draft was being saved.';
  end if;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_document.organization_id,
    v_user_id,
    'document.draft_updated',
    'document',
    v_document.id,
    pg_catalog.jsonb_build_object(
      'document_type', p_document_type,
      'missing_field_count', pg_catalog.cardinality(coalesce(p_missing_fields, array[]::text[]))
    )
  );

  return pg_catalog.jsonb_build_object(
    'document_id', p_document_id,
    'document_type', p_document_type,
    'processing_status', v_processing_status
  );
end;
$update_document$;

revoke all on function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[])
  from public, anon;
grant execute on function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[])
  to authenticated;

comment on function public.update_kyrqen_document_draft(uuid, text, jsonb, jsonb, text[]) is
'Edits a pending unlinked extraction draft for an authenticated organization operator. It cannot approve a document, create a shipment, alter a source file, or change its SHA-256 fingerprint.';

commit;
