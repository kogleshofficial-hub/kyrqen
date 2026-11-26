-- Preserve legacy extraction PATCH compatibility while protecting shipment approval.
-- Authenticated operators may edit extraction fields. Changes to shipment links
-- and review state are allowed only while the existing approval RPC is running.

revoke update on table public.documents from authenticated;
revoke update (
  document_type, processing_status, extracted_data, field_evidence,
  missing_fields, processing_error, shipment_id, extraction_review_status
) on table public.documents from authenticated;

grant update (
  document_type, processing_status, extracted_data, field_evidence,
  missing_fields, processing_error, shipment_id, extraction_review_status
) on table public.documents to authenticated;

create or replace function private.guard_document_approval_state_changes()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if (
    new.shipment_id is distinct from old.shipment_id
    or new.extraction_review_status is distinct from old.extraction_review_status
    or new.approved_at is distinct from old.approved_at
    or new.approved_by is distinct from old.approved_by
  ) and coalesce(pg_catalog.current_setting('kyrqen.approval_rpc', true), '') <> 'on' then
    raise exception using
      errcode = '42501',
      message = 'Shipment linking and review decisions must use the authorized approval transaction.';
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_document_approval_state_changes() from public, anon, authenticated;
drop trigger if exists documents_guard_approval_state_changes on public.documents;
create trigger documents_guard_approval_state_changes
  before update of shipment_id, extraction_review_status, approved_at, approved_by
  on public.documents
  for each row execute function private.guard_document_approval_state_changes();

CREATE OR REPLACE FUNCTION public.review_kyrqen_document(p_document_id uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_document public.documents%rowtype;
  v_data jsonb;
  v_tracking text;
  v_reference text;
  v_container_numbers text[] := array[]::text[];
  v_hs_codes text[] := array[]::text[];
  v_container text;
  v_match_count integer := 0;
  v_shipment_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception using errcode = '22023', message = 'Unsupported review decision.';
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not private.is_org_member(
    v_document.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to review this document.';
  end if;

  perform pg_catalog.set_config('kyrqen.approval_rpc', 'on', true);

  perform pg_catalog.set_config('kyrqen.approval_rpc', 'on', true);

  if v_document.extraction_review_status <> 'pending' then
    if p_decision = 'approve'
       and v_document.extraction_review_status = 'approved'
       and v_document.shipment_id is not null then
      return pg_catalog.jsonb_build_object(
        'decision', 'approved',
        'document_id', v_document.id,
        'shipment_id', v_document.shipment_id,
        'already_reviewed', true
      );
    elsif p_decision = 'reject'
       and v_document.extraction_review_status = 'rejected'
       and v_document.shipment_id is null then
      return pg_catalog.jsonb_build_object(
        'decision', 'rejected',
        'document_id', v_document.id,
        'shipment_id', null,
        'already_reviewed', true
      );
    end if;

    raise exception using errcode = '55000', message = 'This document has already been reviewed with a different decision.';
  end if;

  if p_decision = 'reject' then
    if v_document.shipment_id is not null then
      raise exception using errcode = '55000', message = 'This document is already linked to a shipment and cannot be rejected by the pending-review action.';
    end if;

    update public.documents
       set extraction_review_status = 'rejected'
     where id = v_document.id
       and organization_id = v_document.organization_id;

    insert into public.audit_logs (
      organization_id, actor_id, action, entity_type, entity_id, metadata
    ) values (
      v_document.organization_id,
      (select auth.uid()),
      'document.review_rejected',
      'document',
      v_document.id,
      pg_catalog.jsonb_build_object('decision', 'reject')
    );

    return pg_catalog.jsonb_build_object(
      'decision', 'rejected',
      'document_id', v_document.id,
      'shipment_id', null
    );
  end if;

  if v_document.processing_status <> 'processed' then
    raise exception using errcode = '55000', message = 'This extraction is incomplete and cannot yet create a shipment.';
  end if;

  if pg_catalog.cardinality(coalesce(v_document.missing_fields, array[]::text[])) > 0 then
    raise exception using errcode = '55000', message = 'Required fields or validation checks remain unresolved.';
  end if;

  if pg_catalog.jsonb_typeof(v_document.extracted_data) <> 'object' then
    raise exception using errcode = '22023', message = 'The document has no valid structured extraction to approve.';
  end if;

  v_data := v_document.extracted_data;
  v_tracking := nullif(pg_catalog.btrim(v_data ->> 'tracking_number'), '');
  v_reference := coalesce(
    nullif(pg_catalog.btrim(v_data ->> 'primary_reference_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'house_bill_of_lading_number'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'booking_reference'), ''),
    nullif(pg_catalog.btrim(v_data ->> 'shipment_reference'), ''),
    v_tracking
  );

  if pg_catalog.jsonb_typeof(v_data -> 'container_numbers') = 'array' then
    select coalesce(pg_catalog.array_agg(item), array[]::text[])
      into v_container_numbers
      from pg_catalog.jsonb_array_elements_text(v_data -> 'container_numbers') as entry(item);
  end if;

  if pg_catalog.jsonb_typeof(v_data -> 'hs_codes') = 'array' then
    select coalesce(pg_catalog.array_agg(item), array[]::text[])
      into v_hs_codes
      from pg_catalog.jsonb_array_elements_text(v_data -> 'hs_codes') as entry(item);
  end if;

  -- Re-check the document-specific minimum fields at the database boundary.
  if v_reference is null then
    raise exception using errcode = '55000', message = 'A primary document reference is required before approval.';
  end if;

  if nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
     and nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null then
    raise exception using errcode = '55000', message = 'At least one shipper or consignee party is required before approval.';
  end if;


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

    v_reference is null
    or nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'origin_port'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'destination_port'), '') is null
  ) then
    raise exception using errcode = '55000', message = 'Bill of Lading required fields are incomplete.';
  elsif v_document.document_type = 'commercial_invoice' and (
    nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.jsonb_typeof(v_data -> 'declared_value') <> 'number'
    or (v_data ->> 'declared_value')::numeric < 0
    or coalesce(v_data ->> 'declared_currency', '') !~ '^[A-Z]{3}$'
  ) then
    raise exception using errcode = '55000', message = 'Commercial Invoice required fields are incomplete.';
  elsif v_document.document_type = 'packing_list' and (
    pg_catalog.jsonb_typeof(v_data -> 'package_count') <> 'number'
    or (v_data ->> 'package_count')::numeric < 0
    or pg_catalog.trunc((v_data ->> 'package_count')::numeric) <> (v_data ->> 'package_count')::numeric
    or pg_catalog.jsonb_typeof(v_data -> 'gross_weight') <> 'number'
    or (v_data ->> 'gross_weight')::numeric <= 0
    or coalesce(v_data ->> 'weight_unit', '') not in ('kg', 'lb', 'mt', 'ton')
  ) then
    raise exception using errcode = '55000', message = 'Packing List required fields are incomplete.';
  elsif v_document.document_type = 'customs_declaration' and (
    v_reference is null
    or nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.cardinality(v_hs_codes) = 0
  ) then
    raise exception using errcode = '55000', message = 'Customs Declaration required fields are incomplete.';
  elsif v_document.document_type not in (
    'bill_of_lading', 'commercial_invoice', 'packing_list',
    'customs_declaration', 'consignment_note', 'delivery_order', 'air_waybill'
  ) and v_reference is null then
    raise exception using errcode = '55000', message = 'A shipment reference is required before approval.';
  end if;

  if pg_catalog.jsonb_typeof(v_data -> 'container_numbers') not in ('array', 'null') then
    raise exception using errcode = '22023', message = 'Container numbers must be an array.';
  end if;

  -- ISO 6346 check-digit mismatches are surfaced as document-review warnings.
  -- They do not discard the extracted draft or block an otherwise valid approval.

  if pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number'
    and pg_catalog.jsonb_typeof(v_data -> 'net_weight') = 'number'
    and (v_data ->> 'net_weight')::numeric > (v_data ->> 'gross_weight')::numeric then
    raise exception using errcode = '55000', message = 'Net weight exceeds gross weight and must be reviewed.';
  end if;

  -- Serialize shipment matching/creation for this organization.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_document.organization_id::text, 0)
  );

  select pg_catalog.count(*)
    into v_match_count
    from public.shipments as s
   where s.organization_id = v_document.organization_id
     and (
       (v_document.shipment_id is not null and s.id = v_document.shipment_id)
       or (v_tracking is not null and s.tracking_number = v_tracking)
       or (v_reference is not null and s.reference = v_reference)
       or (pg_catalog.cardinality(v_container_numbers) > 0 and s.container_numbers && v_container_numbers)
     );

  if v_match_count > 1 then
    raise exception using errcode = '55000', message = 'Extracted identifiers match multiple shipment records; manual reconciliation is required.';
  elsif v_match_count = 1 then
    select s.id
      into v_shipment_id
      from public.shipments as s
     where s.organization_id = v_document.organization_id
       and (
         (v_document.shipment_id is not null and s.id = v_document.shipment_id)
         or (v_tracking is not null and s.tracking_number = v_tracking)
         or (v_reference is not null and s.reference = v_reference)
         or (pg_catalog.cardinality(v_container_numbers) > 0 and s.container_numbers && v_container_numbers)
       )
     limit 1;
  else
    insert into public.shipments (
      organization_id, reference, tracking_number, carrier, vessel_or_flight_number,
      shipper, consignee, origin_port, destination_port, container_numbers, gross_weight,
      weight_unit, incoterms, cargo_description, status, created_by, updated_by,
      bill_of_lading_number, house_bill_of_lading_number, booking_reference, scac,
      notify_party, origin_unlocode, destination_unlocode, net_weight, net_weight_unit,
      package_count, package_unit, measurement_cbm, freight_payment_terms,
      declared_value, declared_currency, hs_codes
    ) values (
      v_document.organization_id,
      v_reference,
      v_tracking,
      nullif(pg_catalog.btrim(v_data ->> 'carrier'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'vessel_or_flight_number'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'shipper'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'consignee'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'origin_port'), ''),
      nullif(pg_catalog.btrim(v_data ->> 'destination_port'), ''),
      v_container_numbers,
      case when pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number' then (v_data ->> 'gross_weight')::numeric else null end,
      nullif(v_data ->> 'weight_unit', ''),
      nullif(v_data ->> 'incoterms', ''),
      nullif(pg_catalog.btrim(v_data ->> 'cargo_description'), ''),
      'document_received',
      (select auth.uid()),
      (select auth.uid()),
      nullif(v_data ->> 'bill_of_lading_number', ''),
      nullif(v_data ->> 'house_bill_of_lading_number', ''),
      nullif(v_data ->> 'booking_reference', ''),
      nullif(v_data ->> 'scac', ''),
      nullif(pg_catalog.btrim(v_data ->> 'notify_party'), ''),
      nullif(v_data ->> 'origin_unlocode', ''),
      nullif(v_data ->> 'destination_unlocode', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'net_weight') = 'number' then (v_data ->> 'net_weight')::numeric else null end,
      nullif(v_data ->> 'net_weight_unit', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'package_count') = 'number' then (v_data ->> 'package_count')::numeric::integer else null end,
      nullif(v_data ->> 'package_unit', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'measurement_cbm') = 'number' then (v_data ->> 'measurement_cbm')::numeric else null end,
      nullif(v_data ->> 'freight_payment_terms', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'declared_value') = 'number' then (v_data ->> 'declared_value')::numeric else null end,
      nullif(v_data ->> 'declared_currency', ''),
      v_hs_codes
    )
    returning id into v_shipment_id;
  end if;

  if v_shipment_id is null then
    raise exception using errcode = 'P0001', message = 'Shipment could not be safely resolved.';
  end if;

  update public.documents
     set shipment_id = v_shipment_id,
         extraction_review_status = 'approved',
         approved_at = pg_catalog.now(),
         approved_by = (select auth.uid())
   where id = v_document.id
     and organization_id = v_document.organization_id
     and extraction_review_status = 'pending';

  if not found then
    raise exception using errcode = '55000', message = 'Document review state changed before approval completed.';
  end if;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_document.organization_id,
    (select auth.uid()),
    'document.review_approved',
    'document',
    v_document.id,
    pg_catalog.jsonb_build_object(
      'decision', 'approve',
      'shipment_id', v_shipment_id,
      'document_type', v_document.document_type,
      'document_sha256', v_document.sha256
    )
  );

  return pg_catalog.jsonb_build_object(
    'decision', 'approved',
    'document_id', v_document.id,
    'shipment_id', v_shipment_id
  );
end;
$function$
;
