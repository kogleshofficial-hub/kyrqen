-- Enforce human inspection for every sparse-text / scan candidate page.
-- The browser OCR output remains draft evidence; a database attestation is required
-- before any document in the matching pending packet can create/link a shipment.

begin;

alter table public.documents
  add column if not exists scan_reviewed_at timestamptz,
  add column if not exists scan_reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists scan_review_note text;

create index if not exists idx_documents_org_scan_review_pending
  on public.documents (organization_id, scan_reviewed_at, created_at desc)
  where scan_reviewed_at is null;

create or replace function private.guard_document_scan_review_attestation()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_sensitive_extraction_changed boolean := false;
begin
  if tg_op = 'INSERT' then
    if current_user not in ('postgres', 'service_role')
       and (
         new.scan_reviewed_at is not null
         or new.scan_reviewed_by is not null
         or new.scan_review_note is not null
       ) then
      raise exception using errcode = '42501',
        message = 'Scan inspection attestations can only be recorded through the guarded review action.';
    end if;
    return new;
  end if;

  v_sensitive_extraction_changed :=
    new.extracted_data is distinct from old.extracted_data
    or new.field_evidence is distinct from old.field_evidence;

  if current_user not in ('postgres', 'service_role')
     and not v_sensitive_extraction_changed
     and (
       new.scan_reviewed_at is distinct from old.scan_reviewed_at
       or new.scan_reviewed_by is distinct from old.scan_reviewed_by
       or new.scan_review_note is distinct from old.scan_review_note
     ) then
    raise exception using errcode = '42501',
      message = 'Scan inspection attestations can only be recorded through the guarded review action.';
  end if;

  if v_sensitive_extraction_changed then
    -- Once a source has been classified as containing scan/low-text pages,
    -- an ordinary draft edit cannot erase that review requirement.
    if pg_catalog.jsonb_typeof(coalesce(old.extracted_data, '{}'::jsonb) -> 'scanned_page_numbers') = 'array'
       and pg_catalog.jsonb_array_length(old.extracted_data -> 'scanned_page_numbers') > 0 then
      new.extracted_data := pg_catalog.jsonb_set(
        coalesce(new.extracted_data, '{}'::jsonb),
        '{scanned_page_numbers}',
        old.extracted_data -> 'scanned_page_numbers',
        true
      );
    end if;

    new.scan_reviewed_at := null;
    new.scan_reviewed_by := null;
    new.scan_review_note := null;
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_document_scan_review_attestation() from public, anon, authenticated;

drop trigger if exists trg_guard_document_scan_review_attestation on public.documents;
create trigger trg_guard_document_scan_review_attestation
before insert or update of extracted_data, field_evidence, scan_reviewed_at, scan_reviewed_by, scan_review_note
on public.documents
for each row
execute function private.guard_document_scan_review_attestation();

create or replace function private.record_kyrqen_scan_review_impl(
  p_document_id uuid,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_document public.documents%rowtype;
  v_note text := pg_catalog.btrim(coalesce(p_note, ''));
  v_pages jsonb;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null then
    raise exception using errcode = '22023', message = 'A document identifier is required.';
  end if;

  if pg_catalog.length(v_note) not between 10 and 2000 then
    raise exception using errcode = '22023', message = 'Record what was inspected in a note of 10–2000 characters.';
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
    raise exception using errcode = '42501', message = 'Your workspace role cannot attest scan-page inspection.';
  end if;

  if v_document.extraction_review_status <> 'pending'
     or v_document.shipment_id is not null then
    raise exception using errcode = '55000', message = 'Only a pending, uncommitted document can receive a scan-review attestation.';
  end if;

  if pg_catalog.jsonb_typeof(coalesce(v_document.extracted_data, '{}'::jsonb) -> 'scanned_page_numbers') <> 'array' then
    raise exception using errcode = '55000', message = 'This document has no recorded scan or low-text pages to inspect.';
  end if;

  v_pages := v_document.extracted_data -> 'scanned_page_numbers';
  if pg_catalog.jsonb_array_length(v_pages) = 0 then
    raise exception using errcode = '55000', message = 'This document has no recorded scan or low-text pages to inspect.';
  end if;

  update public.documents
     set scan_reviewed_at = pg_catalog.now(),
         scan_reviewed_by = v_actor,
         scan_review_note = v_note
   where id = v_document.id
     and organization_id = v_document.organization_id
     and extraction_review_status = 'pending'
     and shipment_id is null;

  if not found then
    raise exception using errcode = '55000', message = 'The document review state changed before the inspection attestation could be saved.';
  end if;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_document.organization_id,
    v_actor,
    'document.scan_pages_reviewed',
    'document',
    v_document.id,
    pg_catalog.jsonb_build_object(
      'scanned_page_numbers', v_pages,
      'ocr_status', v_document.extracted_data ->> 'ocr_status',
      'ocr_engine', v_document.extracted_data ->> 'ocr_engine',
      'review_note', v_note
    )
  );

  return pg_catalog.jsonb_build_object(
    'document_id', v_document.id,
    'scanned_page_numbers', v_pages,
    'scan_reviewed_at', pg_catalog.now(),
    'scan_reviewed_by', v_actor
  );
end;
$function$;

revoke all on function private.record_kyrqen_scan_review_impl(uuid, text) from public, anon;
grant execute on function private.record_kyrqen_scan_review_impl(uuid, text) to authenticated;

create or replace function public.record_kyrqen_scan_review(
  p_document_id uuid,
  p_note text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.record_kyrqen_scan_review_impl(p_document_id, p_note);
$function$;

revoke all on function public.record_kyrqen_scan_review(uuid, text) from public, anon;
grant execute on function public.record_kyrqen_scan_review(uuid, text) to authenticated;

-- Patch the single central approval implementation so every public approval
-- route, including the idempotent wrapper, checks the same attestation.
do $migration$
declare
  v_definition text;
  v_marker text := '  if p_decision = ''reject'' then';
  v_guard text := $guard$
  if p_decision = 'approve' then
    if pg_catalog.jsonb_typeof(coalesce(v_document.extracted_data, '{}'::jsonb) -> 'scanned_page_numbers') = 'array'
       and pg_catalog.jsonb_array_length(v_document.extracted_data -> 'scanned_page_numbers') > 0
       and (
         v_document.scan_reviewed_at is null
         or v_document.scan_reviewed_by is null
         or nullif(pg_catalog.btrim(v_document.scan_review_note), '') is null
       ) then
      raise exception using errcode = '55000',
        message = 'Scan or low-text pages must be opened, visually inspected and attested before shipment approval.';
    end if;

    if exists (
      select 1
        from public.documents as peer
       where peer.organization_id = v_document.organization_id
         and peer.id <> v_document.id
         and peer.shipment_id is null
         and peer.extraction_review_status = 'pending'
         and peer.scan_reviewed_at is null
         and pg_catalog.jsonb_typeof(coalesce(peer.extracted_data, '{}'::jsonb) -> 'scanned_page_numbers') = 'array'
         and pg_catalog.jsonb_array_length(peer.extracted_data -> 'scanned_page_numbers') > 0
         and (
           exists (
             select 1
               from pg_catalog.jsonb_array_elements_text(
                 pg_catalog.jsonb_build_array(
                   v_document.extracted_data ->> 'bill_of_lading_number',
                   v_document.extracted_data ->> 'house_bill_of_lading_number',
                   v_document.extracted_data ->> 'booking_reference',
                   v_document.extracted_data ->> 'shipment_reference',
                   v_document.extracted_data ->> 'tracking_number'
                 )
               ) as current_reference(value)
               join pg_catalog.jsonb_array_elements_text(
                 pg_catalog.jsonb_build_array(
                   peer.extracted_data ->> 'bill_of_lading_number',
                   peer.extracted_data ->> 'house_bill_of_lading_number',
                   peer.extracted_data ->> 'booking_reference',
                   peer.extracted_data ->> 'shipment_reference',
                   peer.extracted_data ->> 'tracking_number'
                 )
               ) as peer_reference(value)
                 on pg_catalog.regexp_replace(pg_catalog.upper(current_reference.value), '[[:space:]-]', '', 'g')
                  = pg_catalog.regexp_replace(pg_catalog.upper(peer_reference.value), '[[:space:]-]', '', 'g')
              where nullif(pg_catalog.btrim(current_reference.value), '') is not null
           )
           or exists (
             select 1
               from pg_catalog.jsonb_array_elements_text(
                 case
                   when pg_catalog.jsonb_typeof(v_document.extracted_data -> 'container_numbers') = 'array'
                     then v_document.extracted_data -> 'container_numbers'
                   else '[]'::jsonb
                 end
               ) as current_container(value)
               join pg_catalog.jsonb_array_elements_text(
                 case
                   when pg_catalog.jsonb_typeof(peer.extracted_data -> 'container_numbers') = 'array'
                     then peer.extracted_data -> 'container_numbers'
                   else '[]'::jsonb
                 end
               ) as peer_container(value)
                 on pg_catalog.regexp_replace(pg_catalog.upper(current_container.value), '[[:space:]-]', '', 'g')
                  = pg_catalog.regexp_replace(pg_catalog.upper(peer_container.value), '[[:space:]-]', '', 'g')
              where nullif(pg_catalog.btrim(current_container.value), '') is not null
           )
         )
    ) then
      raise exception using errcode = '55000',
        message = 'A matching packet document still has uninspected scan or low-text pages. Inspect and attest every pending source in this packet.';
    end if;
  end if;

$guard$;
begin
  v_definition := pg_catalog.pg_get_functiondef('private.review_kyrqen_document_impl(uuid,text)'::regprocedure);

  if pg_catalog.strpos(v_definition, 'SCAN_REVIEW_REQUIRED') = 0 then
    if pg_catalog.strpos(v_definition, v_marker) = 0 then
      raise exception 'Could not locate the guarded approval insertion point in private.review_kyrqen_document_impl.';
    end if;

    v_definition := pg_catalog.replace(
      v_definition,
      v_marker,
      '  -- SCAN_REVIEW_REQUIRED: enforced for direct and idempotent approvals.' || E'\n'
      || v_guard
      || v_marker
    );
    execute v_definition;
  end if;
end;
$migration$;

commit;
