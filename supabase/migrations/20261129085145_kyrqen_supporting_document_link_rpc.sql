-- Privileged, workspace-scoped association of supporting trade records to an existing shipment.
-- This RPC is the only approved path for linking these documents; it preserves the
-- existing documents_guard_approval_state_changes trigger and does not create shipments.

begin;

create or replace function private.link_kyrqen_supporting_document_impl(
  p_document_id uuid,
  p_shipment_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_document public.documents%rowtype;
  v_shipment public.shipments%rowtype;
  v_subtype text;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null or p_shipment_id is null then
    raise exception using errcode = '22023', message = 'A document and existing shipment are required.';
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Supporting document not found.';
  end if;

  if not private.is_org_member(
    v_document.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot link supporting documents.';
  end if;

  if v_document.shipment_id is not null
     or v_document.extraction_review_status <> 'pending'
     or v_document.processing_status <> 'needs_review' then
    raise exception using errcode = '55000', message = 'Only an unlinked supporting document awaiting review can be associated.';
  end if;

  if pg_catalog.jsonb_typeof(v_document.extracted_data) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'The document has no valid structured extraction.';
  end if;

  v_subtype := v_document.extracted_data #>> '{document_specific_fields,document_subtype}';

  if v_document.document_type <> 'other'::public.document_type
     or v_subtype is null
     or v_subtype not in (
       'credit_note',
       'purchase_order',
       'proforma_invoice',
       'certificate_of_origin',
       'arrival_notice',
       'booking_confirmation',
       'shipping_instruction',
       'proof_of_delivery'
     ) then
    raise exception using errcode = '22023', message = 'This document is not a supported shipment-associated trade record.';
  end if;

  if pg_catalog.cardinality(coalesce(v_document.missing_fields, array[]::text[])) <> 1
     or v_document.missing_fields[1] <> 'existing_shipment_association_required' then
    raise exception using errcode = '55000', message = 'Resolve all document-specific extraction fields before linking it.';
  end if;

  select s.*
    into v_shipment
    from public.shipments as s
   where s.id = p_shipment_id
     and s.organization_id = v_document.organization_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'The selected shipment does not exist in this organization.';
  end if;

  perform pg_catalog.set_config('kyrqen.approval_rpc', 'on', true);

  update public.documents
     set shipment_id = v_shipment.id,
         missing_fields = array[]::text[],
         processing_status = 'processed'::public.document_status
   where id = v_document.id
     and organization_id = v_document.organization_id
     and shipment_id is null
     and extraction_review_status = 'pending'
     and processing_status = 'needs_review';

  if not found then
    raise exception using errcode = '55000', message = 'The document changed before the shipment association completed.';
  end if;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_document.organization_id,
    v_actor,
    'document.linked_to_existing_shipment',
    'document',
    v_document.id,
    pg_catalog.jsonb_build_object(
      'shipment_id', v_shipment.id,
      'document_subtype', v_subtype
    )
  );

  return pg_catalog.jsonb_build_object(
    'success', true,
    'document_id', v_document.id,
    'shipment_id', v_shipment.id,
    'document_subtype', v_subtype
  );
end;
$function$;

revoke all on function private.link_kyrqen_supporting_document_impl(uuid, uuid) from public, anon, authenticated;
grant execute on function private.link_kyrqen_supporting_document_impl(uuid, uuid) to authenticated;

create or replace function public.link_kyrqen_supporting_document(
  p_document_id uuid,
  p_shipment_id uuid
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.link_kyrqen_supporting_document_impl(
    p_document_id,
    p_shipment_id
  );
$function$;

revoke all on function public.link_kyrqen_supporting_document(uuid, uuid) from public, anon;
grant execute on function public.link_kyrqen_supporting_document(uuid, uuid) to authenticated;

commit;
