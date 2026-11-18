-- Kyrqen human approval gate for document-to-shipment writes.
-- Safe to apply to an existing database: all schema additions are idempotent.

begin;

alter table public.documents
  add column if not exists field_evidence jsonb not null default '{}'::jsonb,
  add column if not exists extraction_review_status text not null default 'pending',
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users(id) on delete set null;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.documents'::regclass
      and conname = 'documents_extraction_review_status_check'
  ) then
    alter table public.documents
      add constraint documents_extraction_review_status_check
      check (extraction_review_status in ('pending', 'approved', 'rejected'));
  end if;
end
$migration$;

create index if not exists idx_documents_org_review_created
  on public.documents (organization_id, extraction_review_status, created_at desc);

-- ISO 6346 validation is repeated inside the database approval boundary.
-- A valid check digit is only a format/check-digit signal, not proof of ownership.
create or replace function private.kyrqen_iso6346_valid(p_value text)
returns boolean
language plpgsql
immutable
strict
security invoker
set search_path = ''
as $function$
declare
  v_normalized text := pg_catalog.upper(pg_catalog.regexp_replace(p_value, '[[:space:]-]', '', 'g'));
  v_character text;
  v_value integer;
  v_sum bigint := 0;
  v_index integer;
begin
  if v_normalized !~ '^[A-Z]{3}[UJZ][0-9]{7}$' then
    return false;
  end if;

  for v_index in 1..10 loop
    v_character := pg_catalog.substr(v_normalized, v_index, 1);

    if v_character ~ '^[0-9]$' then
      v_value := v_character::integer;
    else
      v_value := case v_character
        when 'A' then 10 when 'B' then 12 when 'C' then 13
        when 'D' then 14 when 'E' then 15 when 'F' then 16
        when 'G' then 17 when 'H' then 18 when 'I' then 19
        when 'J' then 20 when 'K' then 21 when 'L' then 23
        when 'M' then 24 when 'N' then 25 when 'O' then 26
        when 'P' then 27 when 'Q' then 28 when 'R' then 29
        when 'S' then 30 when 'T' then 31 when 'U' then 32
        when 'V' then 34 when 'W' then 35 when 'X' then 36
        when 'Y' then 37 when 'Z' then 38
        else null
      end;
    end if;

    if v_value is null then
      return false;
    end if;

    v_sum := v_sum + (v_value::bigint * pg_catalog.power(2, v_index - 1)::bigint);
  end loop;

  return pg_catalog.mod(pg_catalog.mod(v_sum, 11), 10)::text
    = pg_catalog.substr(v_normalized, 11, 1);
end;
$function$;

revoke all on function private.kyrqen_iso6346_valid(text) from public, anon;
grant execute on function private.kyrqen_iso6346_valid(text) to authenticated;

-- This RPC is SECURITY INVOKER: the caller's authenticated role and RLS policies
-- remain active. A tenant-scoped advisory lock serializes approval decisions so
-- two simultaneous uploads cannot create duplicate shipments for the same org.
create or replace function public.review_kyrqen_document(
  p_document_id uuid,
  p_decision text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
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

  if p_decision not in ('approve', 'reject') then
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

  if v_document.extraction_review_status <> 'pending' then
    raise exception using errcode = '55000', message = 'This document has already been reviewed.';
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

  if pg_catalog.cardinality(pg_catalog.coalesce(v_document.missing_fields, array[]::text[])) > 0 then
    raise exception using errcode = '55000', message = 'Required fields or validation checks remain unresolved.';
  end if;

  if pg_catalog.jsonb_typeof(v_document.extracted_data) <> 'object' then
    raise exception using errcode = '22023', message = 'The document has no valid structured extraction to approve.';
  end if;

  v_data := v_document.extracted_data;
  v_tracking := pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'tracking_number'), '');
  v_reference := pg_catalog.coalesce(
    pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'bill_of_lading_number'), ''),
    pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'house_bill_of_lading_number'), ''),
    pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'booking_reference'), ''),
    pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'shipment_reference'), ''),
    v_tracking
  );

  if pg_catalog.jsonb_typeof(v_data -> 'container_numbers') = 'array' then
    select pg_catalog.coalesce(pg_catalog.array_agg(item), array[]::text[])
      into v_container_numbers
      from pg_catalog.jsonb_array_elements_text(v_data -> 'container_numbers') as entry(item);
  end if;

  if pg_catalog.jsonb_typeof(v_data -> 'hs_codes') = 'array' then
    select pg_catalog.coalesce(pg_catalog.array_agg(item), array[]::text[])
      into v_hs_codes
      from pg_catalog.jsonb_array_elements_text(v_data -> 'hs_codes') as entry(item);
  end if;

  -- Re-check the document-specific minimum fields at the database boundary.
  if v_document.document_type = 'bill_of_lading' and (
    v_reference is null
    or pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'origin_port'), '') is null
    or pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'destination_port'), '') is null
  ) then
    raise exception using errcode = '55000', message = 'Bill of Lading required fields are incomplete.';
  elsif v_document.document_type = 'commercial_invoice' and (
    pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.jsonb_typeof(v_data -> 'declared_value') <> 'number'
    or (v_data ->> 'declared_value')::numeric < 0
    or coalesce(v_data ->> 'declared_currency', '') !~ '^[A-Z]{3}$'
  ) then
    raise exception using errcode = '55000', message = 'Commercial Invoice required fields are incomplete.';
  elsif v_document.document_type = 'packing_list' and (
    pg_catalog.jsonb_typeof(v_data -> 'package_count') <> 'number'
    or (v_data ->> 'package_count')::numeric < 0
    or pg_catalog.jsonb_typeof(v_data -> 'gross_weight') <> 'number'
    or (v_data ->> 'gross_weight')::numeric <= 0
    or coalesce(v_data ->> 'weight_unit', '') not in ('kg', 'lb', 'mt', 'ton')
  ) then
    raise exception using errcode = '55000', message = 'Packing List required fields are incomplete.';
  elsif v_document.document_type = 'customs_declaration' and (
    v_reference is null
    or pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'shipper'), '') is null
    or pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'consignee'), '') is null
    or pg_catalog.cardinality(v_hs_codes) = 0
  ) then
    raise exception using errcode = '55000', message = 'Customs Declaration required fields are incomplete.';
  elsif v_document.document_type not in ('bill_of_lading', 'commercial_invoice', 'packing_list', 'customs_declaration')
    and v_reference is null then
    raise exception using errcode = '55000', message = 'A shipment reference is required before approval.';
  end if;

  if pg_catalog.jsonb_typeof(v_data -> 'container_numbers') not in ('array', 'null') then
    raise exception using errcode = '22023', message = 'Container numbers must be an array.';
  end if;

  foreach v_container in array v_container_numbers loop
    if not private.kyrqen_iso6346_valid(v_container) then
      raise exception using errcode = '55000', message = 'A container number failed ISO 6346 check-digit validation.';
    end if;
  end loop;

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
      pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'carrier'), ''),
      pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'vessel_or_flight_number'), ''),
      pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'shipper'), ''),
      pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'consignee'), ''),
      pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'origin_port'), ''),
      pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'destination_port'), ''),
      v_container_numbers,
      case when pg_catalog.jsonb_typeof(v_data -> 'gross_weight') = 'number' then (v_data ->> 'gross_weight')::numeric else null end,
      pg_catalog.nullif(v_data ->> 'weight_unit', ''),
      pg_catalog.nullif(v_data ->> 'incoterms', ''),
      pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'cargo_description'), ''),
      'document_received',
      (select auth.uid()),
      (select auth.uid()),
      pg_catalog.nullif(v_data ->> 'bill_of_lading_number', ''),
      pg_catalog.nullif(v_data ->> 'house_bill_of_lading_number', ''),
      pg_catalog.nullif(v_data ->> 'booking_reference', ''),
      pg_catalog.nullif(v_data ->> 'scac', ''),
      pg_catalog.nullif(pg_catalog.btrim(v_data ->> 'notify_party'), ''),
      pg_catalog.nullif(v_data ->> 'origin_unlocode', ''),
      pg_catalog.nullif(v_data ->> 'destination_unlocode', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'net_weight') = 'number' then (v_data ->> 'net_weight')::numeric else null end,
      pg_catalog.nullif(v_data ->> 'net_weight_unit', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'package_count') = 'number' then (v_data ->> 'package_count')::numeric::integer else null end,
      pg_catalog.nullif(v_data ->> 'package_unit', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'measurement_cbm') = 'number' then (v_data ->> 'measurement_cbm')::numeric else null end,
      pg_catalog.nullif(v_data ->> 'freight_payment_terms', ''),
      case when pg_catalog.jsonb_typeof(v_data -> 'declared_value') = 'number' then (v_data ->> 'declared_value')::numeric else null end,
      pg_catalog.nullif(v_data ->> 'declared_currency', ''),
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
      'document_type', v_document.document_type
    )
  );

  return pg_catalog.jsonb_build_object(
    'decision', 'approved',
    'document_id', v_document.id,
    'shipment_id', v_shipment_id
  );
end;
$function$;

revoke all on function public.review_kyrqen_document(uuid, text) from public, anon;
grant execute on function public.review_kyrqen_document(uuid, text) to authenticated;

commit;
