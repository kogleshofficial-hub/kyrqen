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


-- The approval RPC is SECURITY DEFINER after direct shipment-write privileges are
-- removed. Its audit insert bypasses client RLS; a private trigger copies the
-- immutable document fingerprint into that same transaction's audit metadata.
create or replace function private.attach_kyrqen_document_sha256_to_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $kyrqen_audit$
declare
  v_document_sha256 character(64);
begin
  if new.action = 'document.review_approved'
     and new.entity_type = 'document'
     and new.entity_id is not null then
    select d.sha256
      into v_document_sha256
      from public.documents as d
     where d.id = new.entity_id
       and d.organization_id = new.organization_id;

    if v_document_sha256 is not null then
      new.metadata := coalesce(new.metadata, '{}'::jsonb)
        || pg_catalog.jsonb_build_object('document_sha256', v_document_sha256);
    end if;
  end if;
  return new;
end;
$kyrqen_audit$;

revoke all on function private.attach_kyrqen_document_sha256_to_audit()
  from public, anon, authenticated;
drop trigger if exists audit_logs_document_sha256 on public.audit_logs;
create trigger audit_logs_document_sha256
  before insert on public.audit_logs
  for each row execute function private.attach_kyrqen_document_sha256_to_audit();

-- A direct API insert must not be able to impersonate the approval RPC's audit event.
drop policy if exists audit_logs_insert on public.audit_logs;
create policy audit_logs_insert on public.audit_logs
  for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and action <> 'document.review_approved'
    and private.is_org_member(organization_id)
  );

-- Existing historical duplicates prevent a unique index without data review.
-- This non-unique index supports the per-organization SHA-256 duplicate check.
create index if not exists idx_documents_organization_sha256
  on public.documents (organization_id, sha256);

commit;
