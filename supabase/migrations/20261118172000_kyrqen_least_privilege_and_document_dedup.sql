-- Kyrqen: harden direct Data API permissions and the human approval boundary.
-- Existing customer data is retained. Existing duplicate PDF rows are not deleted.

begin;

-- New public-schema objects must not inherit the broad default Data API grants
-- that were present on the project. Future migrations must grant access explicitly.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;

-- RLS does not protect TRUNCATE, REFERENCES or TRIGGER privileges.
revoke truncate, references, trigger on all tables in schema public
  from anon, authenticated;

-- Discrepancy rows are tenant-scoped and must never be available to anon.
revoke all on table public.shipment_discrepancies from anon;
revoke delete, references, trigger, truncate on table public.shipment_discrepancies
  from authenticated;

-- Tracking credentials are server-only. Keep service_role access, explicitly
-- deny all Data API roles, and document that intent in RLS as well.
revoke all on table public.public_tracking_secrets from anon, authenticated;
drop policy if exists public_tracking_secrets_deny_client_access
  on public.public_tracking_secrets;
create policy public_tracking_secrets_deny_client_access
  on public.public_tracking_secrets
  for all to anon, authenticated
  using (false)
  with check (false);

-- Audit records are append-only for authenticated application roles.
revoke update, delete, references, trigger, truncate
  on table public.audit_logs from anon, authenticated;

-- Record which inference engine produced each draft. This is metadata only;
-- it is not a confidence score or a statement that extracted values are correct.
alter table public.documents
  add column if not exists extraction_provider text not null
    default 'deterministic_pdf_text';

do $constraint$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.documents'::regclass
      and conname = 'documents_extraction_provider_check'
  ) then
    alter table public.documents
      add constraint documents_extraction_provider_check
      check (extraction_provider in (
        'groq_api',
        'openrouter_api',
        'cloudflare_workers_ai',
        'deterministic_pdf_text'
      ));
  end if;
end
$constraint$;

-- Remove historical column-level grants before rebuilding the least-privilege
-- write surface. The browser/server session can upload and finalize drafts, but
-- cannot set shipment links or approval state directly.
revoke insert (
  id, organization_id, shipment_id, document_type, processing_status,
  file_name, content_type, file_size, sha256, storage_path, uploaded_by
) on table public.documents from authenticated;
revoke update (
  shipment_id, document_type, processing_status, extracted_data,
  missing_fields, processing_error
) on table public.documents from authenticated;
revoke insert, update on table public.documents from authenticated;

grant insert (
  id, organization_id, document_type, processing_status,
  file_name, content_type, file_size, sha256, storage_path, uploaded_by
) on table public.documents to authenticated;

grant update (
  document_type, processing_status, extracted_data,
  missing_fields, processing_error, field_evidence, extraction_provider
) on table public.documents to authenticated;

-- Shipment rows are written only by the privileged, membership-checking
-- transactional approval function. No authenticated direct insert/update path.
revoke insert (
  organization_id, reference, tracking_number, carrier, vessel_or_flight_number,
  shipper, consignee, origin_port, destination_port, container_numbers,
  gross_weight, weight_unit, incoterms, cargo_description, status, created_by,
  updated_by, bill_of_lading_number, house_bill_of_lading_number,
  booking_reference, scac, notify_party, origin_unlocode, destination_unlocode,
  net_weight, net_weight_unit, package_count, package_unit, measurement_cbm,
  freight_payment_terms, declared_value, declared_currency, hs_codes
) on table public.shipments from authenticated;
revoke update (
  reference, tracking_number, carrier, vessel_or_flight_number, shipper,
  consignee, origin_port, destination_port, container_numbers, gross_weight,
  weight_unit, incoterms, cargo_description, status, updated_by, updated_at
) on table public.shipments from authenticated;
revoke insert, update on table public.shipments from authenticated;

-- Include the exact SHA-256 fingerprint in the same approval audit transaction.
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

  if pg_catalog.cardinality(coalesce(v_document.missing_fields, array[]::text[])) > 0 then
    raise exception using errcode = '55000', message = 'Required fields or validation checks remain unresolved.';
  end if;

  if pg_catalog.jsonb_typeof(v_document.extracted_data) <> 'object' then
    raise exception using errcode = '22023', message = 'The document has no valid structured extraction to approve.';
  end if;

  v_data := v_document.extracted_data;
  v_tracking := nullif(pg_catalog.btrim(v_data ->> 'tracking_number'), '');
  v_reference := coalesce(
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
  if v_reference is null and pg_catalog.cardinality(v_container_numbers) = 0 then
    raise exception using errcode = '55000', message = 'A shipment reference or valid container identifier is required before approval.';
  end if;

  if v_document.document_type = 'bill_of_lading' and (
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
    or coalesce(v_data ->> 'declared_currency', '') !~ '^[A-Z]{3}
-- auth.uid(), role membership, pending state, field completeness, ISO 6346,
-- and row/advisory locks before writing. It has a fixed empty search_path.
alter function public.review_kyrqen_document(uuid, text)
  security definer;
alter function public.review_kyrqen_document(uuid, text)
  set search_path = '';

revoke all on function public.review_kyrqen_document(uuid, text)
  from public, anon;
grant execute on function public.review_kyrqen_document(uuid, text)
  to authenticated, service_role;

-- Existing historical duplicates prevent a unique index without data review.
-- This non-unique index supports the per-organization SHA-256 duplicate check.
create index if not exists idx_documents_organization_sha256
  on public.documents (organization_id, sha256);

commit;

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
$function$;


-- The review function itself is the only authenticated path that can set
-- shipment_id/extraction_review_status/approved_at/approved_by. It checks
-- auth.uid(), role membership, pending state, field completeness, ISO 6346,
-- and row/advisory locks before writing. It has a fixed empty search_path.
alter function public.review_kyrqen_document(uuid, text)
  security definer;
alter function public.review_kyrqen_document(uuid, text)
  set search_path = '';

revoke all on function public.review_kyrqen_document(uuid, text)
  from public, anon;
grant execute on function public.review_kyrqen_document(uuid, text)
  to authenticated, service_role;

-- Existing historical duplicates prevent a unique index without data review.
-- This non-unique index supports the per-organization SHA-256 duplicate check.
create index if not exists idx_documents_organization_sha256
  on public.documents (organization_id, sha256);

commit;
