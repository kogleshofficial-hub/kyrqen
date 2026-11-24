begin;

alter table public.shipments
  add column if not exists vessel_eta timestamptz,
  add column if not exists free_time_days smallint not null default 5,
  add column if not exists demurrage_deadline timestamptz;

update public.shipments
set free_time_days = 5
where free_time_days is null;

do $constraints$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.shipments'::regclass
      and conname = 'shipments_free_time_days_range_check'
  ) then
    alter table public.shipments
      add constraint shipments_free_time_days_range_check
      check (free_time_days between 0 and 90);
  end if;
end;
$constraints$;

create index if not exists shipments_demurrage_deadline_idx
  on public.shipments (demurrage_deadline)
  where demurrage_deadline is not null;

create index if not exists shipments_vessel_eta_idx
  on public.shipments (vessel_eta)
  where vessel_eta is not null;

comment on column public.shipments.vessel_eta is
  'Operator-confirmed estimated vessel arrival time. It is not a carrier-confirmed event unless verified against the carrier source.';
comment on column public.shipments.free_time_days is
  'Configured free-time allowance in calendar days. Defaults to five days and must be checked against the carrier or terminal tariff.';
comment on column public.shipments.demurrage_deadline is
  'Operator-confirmed last free-time instant. When absent, the dashboard displays a derived estimate from vessel_eta plus free_time_days.';

alter table public.documents
  add column if not exists hs_code_suggestions jsonb not null default '[]'::jsonb,
  add column if not exists customs_review_warnings text[] not null default array[]::text[],
  add column if not exists hs_code_review_status text not null default 'not_applicable';

do $document_constraints$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.documents'::regclass
      and conname = 'documents_hs_code_suggestions_array_check'
  ) then
    alter table public.documents
      add constraint documents_hs_code_suggestions_array_check
      check (pg_catalog.jsonb_typeof(hs_code_suggestions) = 'array');
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.documents'::regclass
      and conname = 'documents_hs_code_review_status_check'
  ) then
    alter table public.documents
      add constraint documents_hs_code_review_status_check
      check (hs_code_review_status in ('needs_review', 'reviewed', 'no_suggestions', 'not_applicable'));
  end if;
end;
$document_constraints$;

create or replace function private.sync_document_customs_review()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
  v_suggestions jsonb;
  v_warnings text[];
begin
  if tg_op = 'UPDATE'
     and new.extracted_data is not distinct from old.extracted_data
     and new.document_type is not distinct from old.document_type then
    return new;
  end if;

  v_suggestions := case
    when pg_catalog.jsonb_typeof(new.extracted_data -> 'hs_code_suggestions') = 'array'
      then new.extracted_data -> 'hs_code_suggestions'
    else '[]'::jsonb
  end;

  select coalesce(
    pg_catalog.array_agg(coalesce(item ->> 'message', item::text)),
    array[]::text[]
  )
  into v_warnings
  from pg_catalog.jsonb_array_elements(
    case
      when pg_catalog.jsonb_typeof(new.extracted_data -> 'customs_review_warnings') = 'array'
        then new.extracted_data -> 'customs_review_warnings'
      else '[]'::jsonb
    end
  ) as warning(item);

  new.hs_code_suggestions := v_suggestions;
  new.customs_review_warnings := v_warnings;
  new.hs_code_review_status := case
    when pg_catalog.jsonb_array_length(v_suggestions) > 0 then 'needs_review'
    when new.document_type in ('commercial_invoice'::public.document_type, 'packing_list'::public.document_type)
      then 'no_suggestions'
    else 'not_applicable'
  end;

  return new;
end;
$function$;

revoke all on function private.sync_document_customs_review() from public, anon, authenticated;

drop trigger if exists documents_sync_customs_review on public.documents;
create trigger documents_sync_customs_review
before insert or update of extracted_data, document_type
on public.documents
for each row
execute function private.sync_document_customs_review();

comment on column public.documents.hs_code_suggestions is
  'Machine-generated HS6 candidates with rule-match scores and explanations. They are review suggestions, not official tariff classifications.';
comment on column public.documents.customs_review_warnings is
  'Customs-preparation warnings derived from readable source text and captured fields. Operators must resolve them before filing.';
comment on column public.documents.hs_code_review_status is
  'Review state for HS code suggestions. Extraction never marks suggestions as customs-approved.';

alter table public.invoice_audits
  add column if not exists quoted_line_items jsonb not null default '[]'::jsonb,
  add column if not exists invoiced_line_items jsonb not null default '[]'::jsonb,
  add column if not exists line_item_variances jsonb not null default '[]'::jsonb;

do $audit_constraints$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.invoice_audits'::regclass
      and conname = 'invoice_audits_quoted_line_items_array_check'
  ) then
    alter table public.invoice_audits
      add constraint invoice_audits_quoted_line_items_array_check
      check (pg_catalog.jsonb_typeof(quoted_line_items) = 'array');
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.invoice_audits'::regclass
      and conname = 'invoice_audits_invoiced_line_items_array_check'
  ) then
    alter table public.invoice_audits
      add constraint invoice_audits_invoiced_line_items_array_check
      check (pg_catalog.jsonb_typeof(invoiced_line_items) = 'array');
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.invoice_audits'::regclass
      and conname = 'invoice_audits_line_item_variances_array_check'
  ) then
    alter table public.invoice_audits
      add constraint invoice_audits_line_item_variances_array_check
      check (pg_catalog.jsonb_typeof(line_item_variances) = 'array');
  end if;
end;
$audit_constraints$;

alter table public.invoice_audits enable row level security;

drop policy if exists invoice_audits_select on public.invoice_audits;
create policy invoice_audits_select
on public.invoice_audits
for select
to authenticated
using (
  private.is_org_member(
    organization_id,
    array['owner', 'admin', 'finance']::public.organization_role[]
  )
);

drop policy if exists invoice_audits_insert on public.invoice_audits;
create policy invoice_audits_insert
on public.invoice_audits
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and private.is_org_member(
    organization_id,
    array['owner', 'admin', 'finance']::public.organization_role[]
  )
);

drop policy if exists invoice_audits_update on public.invoice_audits;
create policy invoice_audits_update
on public.invoice_audits
for update
to authenticated
using (
  private.is_org_member(
    organization_id,
    array['owner', 'admin', 'finance']::public.organization_role[]
  )
)
with check (
  private.is_org_member(
    organization_id,
    array['owner', 'admin', 'finance']::public.organization_role[]
  )
);

revoke all on public.invoice_audits from public, anon, authenticated;
grant select, insert, update on public.invoice_audits to authenticated;



create or replace function public.kyrqen_update_shipment_free_time(
  p_shipment_id uuid,
  p_vessel_eta timestamptz,
  p_free_time_days smallint,
  p_demurrage_deadline timestamptz
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid;
  v_organization_id uuid;
  v_shipment_status public.shipment_status;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  if p_free_time_days is null or p_free_time_days < 0 or p_free_time_days > 90 then
    raise exception using errcode = '22023', message = 'Free-time days must be between 0 and 90.';
  end if;

  select shipment.organization_id, shipment.status
  into v_organization_id, v_shipment_status
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Shipment not found.';
  end if;

  if v_shipment_status = 'delivered'::public.shipment_status then
    raise exception using errcode = '23514', message = 'Free-time dates cannot be changed on a delivered shipment.';
  end if;

  if p_vessel_eta is not null
     and p_demurrage_deadline is not null
     and p_demurrage_deadline < p_vessel_eta then
    raise exception using errcode = '22023', message = 'Demurrage deadline cannot be earlier than vessel ETA.';
  end if;

  if not private.is_org_member(
    v_organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to update shipment free-time details.';
  end if;

  update public.shipments
  set vessel_eta = p_vessel_eta,
      free_time_days = p_free_time_days,
      demurrage_deadline = p_demurrage_deadline,
      updated_at = pg_catalog.now(),
      updated_by = v_user_id
  where id = p_shipment_id
    and organization_id = v_organization_id;

  insert into public.audit_logs (
    organization_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_organization_id,
    v_user_id,
    'shipment.free_time_updated',
    'shipment',
    p_shipment_id,
    pg_catalog.jsonb_build_object(
      'vessel_eta', p_vessel_eta,
      'free_time_days', p_free_time_days,
      'demurrage_deadline', p_demurrage_deadline
    )
  );
end;
$function$;

revoke all on function public.kyrqen_update_shipment_free_time(uuid, timestamptz, smallint, timestamptz)
  from public, anon, authenticated;
grant execute on function public.kyrqen_update_shipment_free_time(uuid, timestamptz, smallint, timestamptz)
  to authenticated;

comment on function public.kyrqen_update_shipment_free_time(uuid, timestamptz, smallint, timestamptz) is
  'Authenticated owner/admin/ops RPC to update only vessel ETA and free-time fields, with an audit-log event.';

create or replace function public.kyrqen_create_carrier_charge_audit(
  p_shipment_id uuid,
  p_quote_document_id uuid,
  p_invoice_document_id uuid,
  p_currency character(3),
  p_quoted_total numeric,
  p_invoiced_total numeric,
  p_discrepancy_total numeric,
  p_quoted_line_items jsonb,
  p_invoiced_line_items jsonb,
  p_line_item_variances jsonb,
  p_findings jsonb,
  p_dispute_email_draft text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid;
  v_organization_id uuid;
  v_quote public.documents%rowtype;
  v_invoice public.documents%rowtype;
  v_audit_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  if p_quote_document_id = p_invoice_document_id then
    raise exception using errcode = '22023', message = 'Quote and invoice must be different documents.';
  end if;

  if p_currency is null or p_currency !~ '^[A-Z]{3}
    raise exception using errcode = '22023', message = 'A three-letter uppercase currency is required.';
  end if;

  if p_quoted_total is not null and p_quoted_total < 0
     or p_invoiced_total is not null and p_invoiced_total < 0
     or p_discrepancy_total is null or p_discrepancy_total < 0 then
    raise exception using errcode = '22023', message = 'Audit amounts must be zero or positive.';
  end if;

  if coalesce(pg_catalog.jsonb_typeof(p_quoted_line_items), '') <> 'array'
     or coalesce(pg_catalog.jsonb_typeof(p_invoiced_line_items), '') <> 'array'
     or coalesce(pg_catalog.jsonb_typeof(p_line_item_variances), '') <> 'array'
     or coalesce(pg_catalog.jsonb_typeof(p_findings), '') <> 'array' then
    raise exception using errcode = '22023', message = 'Line items and findings must be JSON arrays.';
  end if;

  select shipment.organization_id
  into v_organization_id
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Shipment not found.';
  end if;

  if not private.is_org_member(
    v_organization_id,
    array['owner', 'admin', 'finance']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to run a carrier charge audit.';
  end if;

  select document.*
  into v_quote
  from public.documents as document
  where document.id = p_quote_document_id
    and document.organization_id = v_organization_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Approved carrier quote not found in this workspace.';
  end if;

  select document.*
  into v_invoice
  from public.documents as document
  where document.id = p_invoice_document_id
    and document.organization_id = v_organization_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Approved final invoice not found in this workspace.';
  end if;

  if v_quote.processing_status <> 'processed'
     or v_quote.extraction_review_status <> 'approved'
     or v_quote.extracted_data is null then
    raise exception using errcode = '23514', message = 'Carrier quote must be extracted and approved before linking.';
  end if;

  if v_invoice.processing_status <> 'processed'
     or v_invoice.extraction_review_status <> 'approved'
     or v_invoice.extracted_data is null then
    raise exception using errcode = '23514', message = 'Carrier invoice must be extracted and approved before linking.';
  end if;

  if v_quote.shipment_id is not null and v_quote.shipment_id <> p_shipment_id then
    raise exception using errcode = '23514', message = 'Carrier quote is already linked to a different shipment.';
  end if;

  if v_invoice.shipment_id is not null and v_invoice.shipment_id <> p_shipment_id then
    raise exception using errcode = '23514', message = 'Carrier invoice is already linked to a different shipment.';
  end if;

  if not (
    v_quote.file_name ~* '(quote|quotation|booking|rate[ _-]?(confirmation|quote|card)|freight[ _-]?offer)'
    or coalesce(v_quote.extracted_data ->> 'document_role', '') ~* '(quote|booking|rate)'
    or coalesce(v_quote.extracted_data ->> 'document_subtype', '') ~* '(quote|booking|rate)'
    or coalesce(v_quote.extracted_data ->> 'source_document_type', '') ~* '(quote|booking|rate)'
    or coalesce(v_quote.extracted_data ->> 'record_type', '') ~* '(quote|booking|rate)'
  ) then
    raise exception using errcode = '23514', message = 'Quote source must have a quote or booking label.';
  end if;

  if not (
    v_invoice.document_type = 'commercial_invoice'::public.document_type
    or v_invoice.file_name ~* '(invoice|tax[ _-]?invoice|carrier[ _-]?bill)'
    or coalesce(v_invoice.extracted_data ->> 'document_role', '') ~* '(invoice|billing)'
    or coalesce(v_invoice.extracted_data ->> 'document_subtype', '') ~* '(invoice|billing)'
    or coalesce(v_invoice.extracted_data ->> 'source_document_type', '') ~* '(invoice|billing)'
    or coalesce(v_invoice.extracted_data ->> 'record_type', '') ~* '(invoice|billing)'
  ) then
    raise exception using errcode = '23514', message = 'Invoice source must be identified as a commercial or carrier invoice.';
  end if;

  update public.documents
  set shipment_id = p_shipment_id
  where organization_id = v_organization_id
    and id in (p_quote_document_id, p_invoice_document_id)
    and shipment_id is null;

  insert into public.invoice_audits (
    organization_id,
    shipment_id,
    quote_document_id,
    invoice_document_id,
    status,
    currency,
    quoted_total,
    invoiced_total,
    discrepancy_total,
    quoted_line_items,
    invoiced_line_items,
    line_item_variances,
    findings,
    dispute_email_draft,
    created_by
  )
  values (
    v_organization_id,
    p_shipment_id,
    p_quote_document_id,
    p_invoice_document_id,
    'needs_review',
    p_currency,
    p_quoted_total,
    p_invoiced_total,
    p_discrepancy_total,
    p_quoted_line_items,
    p_invoiced_line_items,
    p_line_item_variances,
    p_findings,
    p_dispute_email_draft,
    v_user_id
  )
  returning id into v_audit_id;

  insert into public.audit_logs (
    organization_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_organization_id,
    v_user_id,
    'carrier_charge_audit.created',
    'invoice_audit',
    v_audit_id,
    pg_catalog.jsonb_build_object(
      'shipment_id', p_shipment_id,
      'quote_document_id', p_quote_document_id,
      'invoice_document_id', p_invoice_document_id,
      'currency', p_currency,
      'discrepancy_total', p_discrepancy_total
    )
  );

  return v_audit_id;
end;
$function$;

revoke all on function public.kyrqen_create_carrier_charge_audit(
  uuid, uuid, uuid, character, numeric, numeric, numeric, jsonb, jsonb, jsonb, jsonb, text
) from public, anon, authenticated;
grant execute on function public.kyrqen_create_carrier_charge_audit(
  uuid, uuid, uuid, character, numeric, numeric, numeric, jsonb, jsonb, jsonb, jsonb, text
) to authenticated;

comment on function public.kyrqen_create_carrier_charge_audit(
  uuid, uuid, uuid, character, numeric, numeric, numeric, jsonb, jsonb, jsonb, jsonb, text
) is
  'Authenticated owner/admin/finance RPC that links two already-approved freight documents to a shipment and records the charge audit in one transaction.';

commit;
 then
    raise exception using errcode = '22023', message = 'A three-letter uppercase currency is required.';
  end if;

  if p_quoted_total is not null and p_quoted_total < 0
     or p_invoiced_total is not null and p_invoiced_total < 0
     or p_discrepancy_total is null or p_discrepancy_total < 0 then
    raise exception using errcode = '22023', message = 'Audit amounts must be zero or positive.';
  end if;

  if pg_catalog.jsonb_typeof(p_quoted_line_items) <> 'array'
     or pg_catalog.jsonb_typeof(p_invoiced_line_items) <> 'array'
     or pg_catalog.jsonb_typeof(p_line_item_variances) <> 'array'
     or pg_catalog.jsonb_typeof(p_findings) <> 'array' then
    raise exception using errcode = '22023', message = 'Line items and findings must be JSON arrays.';
  end if;

  select shipment.organization_id
  into v_organization_id
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Shipment not found.';
  end if;

  if not private.is_org_member(
    v_organization_id,
    array['owner', 'admin', 'finance']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to run a carrier charge audit.';
  end if;

  select document.*
  into v_quote
  from public.documents as document
  where document.id = p_quote_document_id
    and document.organization_id = v_organization_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Approved carrier quote not found in this workspace.';
  end if;

  select document.*
  into v_invoice
  from public.documents as document
  where document.id = p_invoice_document_id
    and document.organization_id = v_organization_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Approved final invoice not found in this workspace.';
  end if;

  if v_quote.processing_status <> 'processed'
     or v_quote.extraction_review_status <> 'approved'
     or v_quote.extracted_data is null then
    raise exception using errcode = '23514', message = 'Carrier quote must be extracted and approved before linking.';
  end if;

  if v_invoice.processing_status <> 'processed'
     or v_invoice.extraction_review_status <> 'approved'
     or v_invoice.extracted_data is null then
    raise exception using errcode = '23514', message = 'Carrier invoice must be extracted and approved before linking.';
  end if;

  if v_quote.shipment_id is not null and v_quote.shipment_id <> p_shipment_id then
    raise exception using errcode = '23514', message = 'Carrier quote is already linked to a different shipment.';
  end if;

  if v_invoice.shipment_id is not null and v_invoice.shipment_id <> p_shipment_id then
    raise exception using errcode = '23514', message = 'Carrier invoice is already linked to a different shipment.';
  end if;

  if not (
    v_quote.file_name ~* '(quote|quotation|booking|rate[ _-]?(confirmation|quote|card)|freight[ _-]?offer)'
    or coalesce(v_quote.extracted_data ->> 'document_role', '') ~* '(quote|booking|rate)'
    or coalesce(v_quote.extracted_data ->> 'document_subtype', '') ~* '(quote|booking|rate)'
  ) then
    raise exception using errcode = '23514', message = 'Quote source must have a quote or booking label.';
  end if;

  if not (
    v_invoice.document_type = 'commercial_invoice'::public.document_type
    or v_invoice.file_name ~* '(invoice|tax[ _-]?invoice|carrier[ _-]?bill)'
    or coalesce(v_invoice.extracted_data ->> 'document_role', '') ~* '(invoice|billing)'
  ) then
    raise exception using errcode = '23514', message = 'Invoice source must be identified as a commercial or carrier invoice.';
  end if;

  update public.documents
  set shipment_id = p_shipment_id
  where organization_id = v_organization_id
    and id in (p_quote_document_id, p_invoice_document_id)
    and shipment_id is null;

  insert into public.invoice_audits (
    organization_id,
    shipment_id,
    quote_document_id,
    invoice_document_id,
    status,
    currency,
    quoted_total,
    invoiced_total,
    discrepancy_total,
    quoted_line_items,
    invoiced_line_items,
    line_item_variances,
    findings,
    dispute_email_draft,
    created_by
  )
  values (
    v_organization_id,
    p_shipment_id,
    p_quote_document_id,
    p_invoice_document_id,
    'needs_review',
    p_currency,
    p_quoted_total,
    p_invoiced_total,
    p_discrepancy_total,
    p_quoted_line_items,
    p_invoiced_line_items,
    p_line_item_variances,
    p_findings,
    p_dispute_email_draft,
    v_user_id
  )
  returning id into v_audit_id;

  insert into public.audit_logs (
    organization_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_organization_id,
    v_user_id,
    'carrier_charge_audit.created',
    'invoice_audit',
    v_audit_id,
    pg_catalog.jsonb_build_object(
      'shipment_id', p_shipment_id,
      'quote_document_id', p_quote_document_id,
      'invoice_document_id', p_invoice_document_id,
      'currency', p_currency,
      'discrepancy_total', p_discrepancy_total
    )
  );

  return v_audit_id;
end;
$function$;

revoke all on function public.kyrqen_create_carrier_charge_audit(
  uuid, uuid, uuid, character, numeric, numeric, numeric, jsonb, jsonb, jsonb, jsonb, text
) from public, anon, authenticated;
grant execute on function public.kyrqen_create_carrier_charge_audit(
  uuid, uuid, uuid, character, numeric, numeric, numeric, jsonb, jsonb, jsonb, jsonb, text
) to authenticated;

comment on function public.kyrqen_create_carrier_charge_audit(
  uuid, uuid, uuid, character, numeric, numeric, numeric, jsonb, jsonb, jsonb, jsonb, text
) is
  'Authenticated owner/admin/finance RPC that links two already-approved freight documents to a shipment and records the charge audit in one transaction.';

commit;
