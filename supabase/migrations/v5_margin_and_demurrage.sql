-- Kyrqen V5: revenue protection and free-time risk controls.
-- Additive and safe to re-run. Existing invoice_audits and demurrage columns are retained.

alter table public.shipments
  add column if not exists vessel_eta timestamptz,
  add column if not exists free_time_days integer not null default 5,
  add column if not exists transport_mode text,
  add column if not exists air_waybill_number text,
  add column if not exists vehicle_registration text,
  add column if not exists driver_name text,
  add column if not exists country_of_origin text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.shipments'::regclass
      and conname = 'shipments_free_time_days_nonnegative'
  ) then
    alter table public.shipments
      add constraint shipments_free_time_days_nonnegative
      check (free_time_days >= 0);
  end if;
end
$$;

create index if not exists shipments_vessel_eta_idx
  on public.shipments (organization_id, vessel_eta)
  where status <> 'delivered'::public.shipment_status;

-- A saved ETA + agreed free-time period produces an estimated deadline.
-- An explicitly supplied deadline is retained until ETA/free-time is changed.
create or replace function public.set_shipment_demurrage_deadline()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.vessel_eta is not null and new.demurrage_deadline is null then
      new.demurrage_deadline := new.vessel_eta + pg_catalog.make_interval(days => new.free_time_days);
    end if;
  elsif new.vessel_eta is distinct from old.vessel_eta
     or new.free_time_days is distinct from old.free_time_days then
    if new.vessel_eta is null then
      new.demurrage_deadline := null;
    else
      new.demurrage_deadline := new.vessel_eta + pg_catalog.make_interval(days => new.free_time_days);
    end if;
  elsif new.demurrage_deadline is null and new.vessel_eta is not null then
    new.demurrage_deadline := new.vessel_eta + pg_catalog.make_interval(days => new.free_time_days);
  end if;
  return new;
end;
$$;

drop trigger if exists shipments_set_demurrage_deadline on public.shipments;
create trigger shipments_set_demurrage_deadline
before insert or update of vessel_eta, free_time_days, demurrage_deadline
on public.shipments
for each row
execute function public.set_shipment_demurrage_deadline();

-- Copy extended transport metadata to the shipment only when the existing
-- transactional document review function links an approved draft.
create or replace function public.sync_document_transport_metadata()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.shipment_id is not null
     and (
       old.shipment_id is distinct from new.shipment_id
       or old.extracted_data is distinct from new.extracted_data
     ) then
    update public.shipments
       set transport_mode = nullif(new.extracted_data ->> 'transport_mode', ''),
           air_waybill_number = nullif(new.extracted_data ->> 'air_waybill_number', ''),
           vehicle_registration = nullif(new.extracted_data ->> 'vehicle_registration', ''),
           driver_name = nullif(new.extracted_data ->> 'driver_name', ''),
           country_of_origin = nullif(new.extracted_data ->> 'country_of_origin', '')
     where organization_id = new.organization_id
       and id = new.shipment_id;
  end if;
  return new;
end;
$$;

drop trigger if exists documents_sync_transport_metadata on public.documents;
create trigger documents_sync_transport_metadata
after update of shipment_id, extracted_data
on public.documents
for each row
execute function public.sync_document_transport_metadata();

-- Existing invoice_audits stores summary findings. This child table retains the
-- exact quote/invoice amounts used to create each revenue-protection finding.
create unique index if not exists invoice_audits_organization_id_uidx
  on public.invoice_audits (organization_id, id);

create table if not exists public.invoice_audit_line_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_audit_id uuid not null,
  charge_code text not null check (charge_code in (
    'base_ocean_freight',
    'baf_fuel_surcharge',
    'thc_terminal_handling',
    'documentation_fee',
    'detention_demurrage',
    'total_amount'
  )),
  quoted_amount numeric(14,2) not null check (quoted_amount >= 0),
  invoiced_amount numeric(14,2) not null check (invoiced_amount >= 0),
  variance_amount numeric(14,2)
    generated always as (invoiced_amount - quoted_amount) stored,
  requires_review boolean
    generated always as (abs(invoiced_amount - quoted_amount) > 1.00) stored,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint invoice_audit_line_items_one_code_per_audit
    unique (invoice_audit_id, charge_code),
  constraint invoice_audit_line_items_audit_org_fk
    foreign key (organization_id, invoice_audit_id)
    references public.invoice_audits (organization_id, id)
    on delete cascade
);

create index if not exists invoice_audit_line_items_org_audit_idx
  on public.invoice_audit_line_items (organization_id, invoice_audit_id);

alter table public.invoice_audit_line_items enable row level security;

drop policy if exists invoice_audit_line_items_select on public.invoice_audit_line_items;
create policy invoice_audit_line_items_select
  on public.invoice_audit_line_items
  for select
  to authenticated
  using (
    private.is_org_member(
      organization_id,
      array['owner', 'admin', 'finance']::public.organization_role[]
    )
  );

drop policy if exists invoice_audit_line_items_insert on public.invoice_audit_line_items;
create policy invoice_audit_line_items_insert
  on public.invoice_audit_line_items
  for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(
      organization_id,
      array['owner', 'admin', 'finance']::public.organization_role[]
    )
  );

-- Audit line items are deliberately append-only. Corrections are new audit records.


-- Insert audit summary and detail rows atomically under the caller's RLS context.
create or replace function public.create_invoice_charge_audit(
  p_organization_id uuid,
  p_currency text,
  p_line_items jsonb,
  p_dispute_email_draft text default null,
  p_shipment_id uuid default null,
  p_quote_document_id uuid default null,
  p_invoice_document_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_audit_id uuid;
  v_quoted_total numeric(14,2);
  v_invoiced_total numeric(14,2);
  v_discrepancy_total numeric(14,2);
  v_needs_review boolean;
  v_item record;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if not private.is_org_member(
    p_organization_id,
    array['owner', 'admin', 'finance']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Finance audit permission required.';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}
    raise exception using errcode = '22023', message = 'A valid ISO currency code is required.';
  end if;
  if p_line_items is null
     or pg_catalog.jsonb_typeof(p_line_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_line_items) < 1
     or pg_catalog.jsonb_array_length(p_line_items) > 6 then
    raise exception using errcode = '22023', message = 'Provide between one and six freight charge line items.';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_line_items)
      as x(charge_code text, quoted_amount numeric, invoiced_amount numeric)
    where x.charge_code is null
      or x.charge_code not in (
        'base_ocean_freight', 'baf_fuel_surcharge', 'thc_terminal_handling',
        'documentation_fee', 'detention_demurrage', 'total_amount'
      )
      or x.quoted_amount is null
      or x.invoiced_amount is null
      or x.quoted_amount < 0
      or x.invoiced_amount < 0
  ) then
    raise exception using errcode = '22023', message = 'A charge code or amount is invalid.';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_line_items)
      as x(charge_code text, quoted_amount numeric, invoiced_amount numeric)
    group by x.charge_code
    having pg_catalog.count(*) > 1
  ) then
    raise exception using errcode = '22023', message = 'Each charge code may appear only once in an audit.';
  end if;

  select
    pg_catalog.round(coalesce(
      pg_catalog.sum(x.quoted_amount) filter (where x.charge_code = 'total_amount'),
      pg_catalog.sum(x.quoted_amount) filter (where x.charge_code <> 'total_amount')
    ), 2),
    pg_catalog.round(coalesce(
      pg_catalog.sum(x.invoiced_amount) filter (where x.charge_code = 'total_amount'),
      pg_catalog.sum(x.invoiced_amount) filter (where x.charge_code <> 'total_amount')
    ), 2),
    pg_catalog.round(coalesce(
      pg_catalog.sum(pg_catalog.abs(x.invoiced_amount - x.quoted_amount))
        filter (where x.charge_code <> 'total_amount'),
      pg_catalog.sum(pg_catalog.abs(x.invoiced_amount - x.quoted_amount))
        filter (where x.charge_code = 'total_amount')
    ), 2),
    pg_catalog.bool_or(pg_catalog.abs(x.invoiced_amount - x.quoted_amount) > 1.00)
  into v_quoted_total, v_invoiced_total, v_discrepancy_total, v_needs_review
  from pg_catalog.jsonb_to_recordset(p_line_items)
    as x(charge_code text, quoted_amount numeric, invoiced_amount numeric);

  insert into public.invoice_audits (
    organization_id, shipment_id, quote_document_id, invoice_document_id,
    status, currency, quoted_total, invoiced_total, discrepancy_total,
    findings, dispute_email_draft, created_by
  ) values (
    p_organization_id, p_shipment_id, p_quote_document_id, p_invoice_document_id,
    case when coalesce(v_needs_review, false) then 'needs_review' else 'reviewed' end,
    p_currency, v_quoted_total, v_invoiced_total, v_discrepancy_total,
    p_line_items, p_dispute_email_draft, (select auth.uid())
  )
  returning id into v_audit_id;

  for v_item in
    select *
    from pg_catalog.jsonb_to_recordset(p_line_items)
      as x(charge_code text, quoted_amount numeric, invoiced_amount numeric)
  loop
    insert into public.invoice_audit_line_items (
      organization_id, invoice_audit_id, charge_code,
      quoted_amount, invoiced_amount, currency, created_by
    ) values (
      p_organization_id, v_audit_id, v_item.charge_code,
      v_item.quoted_amount, v_item.invoiced_amount, p_currency, (select auth.uid())
    );
  end loop;

  return v_audit_id;
end;
$$;
 then
    raise exception using errcode = '22023', message = 'A valid ISO currency code is required.';
  end if;
  if pg_catalog.jsonb_typeof(p_line_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_line_items) < 1
     or pg_catalog.jsonb_array_length(p_line_items) > 6 then
    raise exception using errcode = '22023', message = 'Provide between one and six freight charge line items.';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_line_items)
      as x(charge_code text, quoted_amount numeric, invoiced_amount numeric)
    where x.charge_code not in (
      'base_ocean_freight', 'baf_fuel_surcharge', 'thc_terminal_handling',
      'documentation_fee', 'detention_demurrage', 'total_amount'
    )
      or x.quoted_amount is null
      or x.invoiced_amount is null
      or x.quoted_amount < 0
      or x.invoiced_amount < 0
  ) then
    raise exception using errcode = '22023', message = 'A charge code or amount is invalid.';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_line_items)
      as x(charge_code text, quoted_amount numeric, invoiced_amount numeric)
    group by x.charge_code
    having pg_catalog.count(*) > 1
  ) then
    raise exception using errcode = '22023', message = 'Each charge code may appear only once in an audit.';
  end if;

  select
    pg_catalog.round(coalesce(
      pg_catalog.sum(x.quoted_amount) filter (where x.charge_code = 'total_amount'),
      pg_catalog.sum(x.quoted_amount) filter (where x.charge_code <> 'total_amount')
    ), 2),
    pg_catalog.round(coalesce(
      pg_catalog.sum(x.invoiced_amount) filter (where x.charge_code = 'total_amount'),
      pg_catalog.sum(x.invoiced_amount) filter (where x.charge_code <> 'total_amount')
    ), 2),
    pg_catalog.round(coalesce(
      pg_catalog.sum(pg_catalog.abs(x.invoiced_amount - x.quoted_amount))
        filter (where x.charge_code <> 'total_amount'),
      pg_catalog.sum(pg_catalog.abs(x.invoiced_amount - x.quoted_amount))
        filter (where x.charge_code = 'total_amount')
    ), 2),
    pg_catalog.bool_or(pg_catalog.abs(x.invoiced_amount - x.quoted_amount) > 1.00)
  into v_quoted_total, v_invoiced_total, v_discrepancy_total, v_needs_review
  from pg_catalog.jsonb_to_recordset(p_line_items)
    as x(charge_code text, quoted_amount numeric, invoiced_amount numeric);

  insert into public.invoice_audits (
    organization_id, shipment_id, quote_document_id, invoice_document_id,
    status, currency, quoted_total, invoiced_total, discrepancy_total,
    findings, dispute_email_draft, created_by
  ) values (
    p_organization_id, p_shipment_id, p_quote_document_id, p_invoice_document_id,
    case when coalesce(v_needs_review, false) then 'needs_review' else 'matched' end,
    p_currency, v_quoted_total, v_invoiced_total, v_discrepancy_total,
    p_line_items, p_dispute_email_draft, (select auth.uid())
  )
  returning id into v_audit_id;

  for v_item in
    select *
    from pg_catalog.jsonb_to_recordset(p_line_items)
      as x(charge_code text, quoted_amount numeric, invoiced_amount numeric)
  loop
    insert into public.invoice_audit_line_items (
      organization_id, invoice_audit_id, charge_code,
      quoted_amount, invoiced_amount, currency, created_by
    ) values (
      p_organization_id, v_audit_id, v_item.charge_code,
      v_item.quoted_amount, v_item.invoiced_amount, p_currency, (select auth.uid())
    );
  end loop;

  return v_audit_id;
end;
$$;
