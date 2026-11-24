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

commit;
