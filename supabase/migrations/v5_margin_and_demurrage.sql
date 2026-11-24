-- Kyrqen V5: revenue protection and free-time risk controls.
-- Additive and safe to re-run. Existing invoice_audits and demurrage columns are retained.

alter table public.shipments
  add column if not exists vessel_eta timestamptz,
  add column if not exists free_time_days integer not null default 5;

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
