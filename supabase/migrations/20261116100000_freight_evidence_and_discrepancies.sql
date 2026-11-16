-- Kyrqen structured freight fields and cross-document review findings.
-- Additive only: existing shipments and documents remain intact.

begin;

alter table public.shipments
  add column if not exists bill_of_lading_number text,
  add column if not exists house_bill_of_lading_number text,
  add column if not exists booking_reference text,
  add column if not exists scac text,
  add column if not exists notify_party text,
  add column if not exists origin_unlocode text,
  add column if not exists destination_unlocode text,
  add column if not exists net_weight numeric(14,3),
  add column if not exists net_weight_unit text,
  add column if not exists package_count integer,
  add column if not exists package_unit text,
  add column if not exists measurement_cbm numeric(14,3),
  add column if not exists freight_payment_terms text,
  add column if not exists declared_value numeric(18,2),
  add column if not exists declared_currency text,
  add column if not exists hs_codes text[] not null default array[]::text[];

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shipments_scac_format_check') then
    alter table public.shipments
      add constraint shipments_scac_format_check
      check (scac is null or scac ~ '^[A-Z0-9]{4}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_origin_unlocode_format_check') then
    alter table public.shipments
      add constraint shipments_origin_unlocode_format_check
      check (origin_unlocode is null or origin_unlocode ~ '^[A-Z]{2}[A-Z0-9]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_destination_unlocode_format_check') then
    alter table public.shipments
      add constraint shipments_destination_unlocode_format_check
      check (destination_unlocode is null or destination_unlocode ~ '^[A-Z]{2}[A-Z0-9]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_net_weight_check') then
    alter table public.shipments
      add constraint shipments_net_weight_check
      check (net_weight is null or net_weight > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_net_weight_unit_check') then
    alter table public.shipments
      add constraint shipments_net_weight_unit_check
      check (net_weight_unit is null or net_weight_unit in ('kg', 'lb', 'mt', 'ton'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_package_count_check') then
    alter table public.shipments
      add constraint shipments_package_count_check
      check (package_count is null or package_count >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_measurement_cbm_check') then
    alter table public.shipments
      add constraint shipments_measurement_cbm_check
      check (measurement_cbm is null or measurement_cbm >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_freight_payment_terms_check') then
    alter table public.shipments
      add constraint shipments_freight_payment_terms_check
      check (freight_payment_terms is null or freight_payment_terms in ('prepaid', 'collect', 'third_party'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_declared_value_check') then
    alter table public.shipments
      add constraint shipments_declared_value_check
      check (declared_value is null or declared_value >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_declared_currency_check') then
    alter table public.shipments
      add constraint shipments_declared_currency_check
      check (declared_currency is null or declared_currency ~ '^[A-Z]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shipments_hs_codes_check') then
    alter table public.shipments
      add constraint shipments_hs_codes_check
      check (
        cardinality(hs_codes) <= 100
        and array_position(hs_codes, null) is null
        and (select coalesce(bool_and(code ~ '^[0-9]{6}([0-9]{2}([0-9]{2})?)?$'), true) from unnest(hs_codes) as code)
      );
  end if;
end $$;

create index if not exists idx_shipments_org_bill_of_lading
  on public.shipments (organization_id, bill_of_lading_number)
  where bill_of_lading_number is not null;
create index if not exists idx_shipments_org_house_bill
  on public.shipments (organization_id, house_bill_of_lading_number)
  where house_bill_of_lading_number is not null;
create index if not exists idx_shipments_org_booking_reference
  on public.shipments (organization_id, booking_reference)
  where booking_reference is not null;

create table if not exists public.shipment_discrepancies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  rule_code text not null check (length(rule_code) between 1 and 100),
  field_key text not null check (length(field_key) between 1 and 100),
  severity text not null check (severity in ('critical_review', 'warning', 'advisory')),
  status text not null default 'open'
    check (status in ('open', 'resolved', 'accepted', 'false_positive')),
  title text not null check (length(title) between 1 and 200),
  description text not null check (length(description) between 1 and 2000),
  observed_values jsonb not null default '{}'::jsonb
    check (jsonb_typeof(observed_values) = 'object'),
  source_document_ids uuid[] not null default array[]::uuid[],
  created_by uuid references auth.users(id) on delete set null,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipment_discrepancies_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade,
  constraint shipment_discrepancies_rule_field_key
    unique (organization_id, shipment_id, rule_code, field_key)
);

create index if not exists idx_shipment_discrepancies_org_status
  on public.shipment_discrepancies (organization_id, status, created_at desc);
create index if not exists idx_shipment_discrepancies_shipment
  on public.shipment_discrepancies (organization_id, shipment_id, created_at desc);

alter table public.shipment_discrepancies enable row level security;

grant select, insert, update on public.shipment_discrepancies to authenticated;

drop policy if exists shipment_discrepancies_select on public.shipment_discrepancies;
create policy shipment_discrepancies_select
  on public.shipment_discrepancies
  for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists shipment_discrepancies_insert on public.shipment_discrepancies;
create policy shipment_discrepancies_insert
  on public.shipment_discrepancies
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(
      organization_id,
      array['owner'::public.organization_role, 'admin'::public.organization_role, 'ops'::public.organization_role]
    )
  );

drop policy if exists shipment_discrepancies_update on public.shipment_discrepancies;
create policy shipment_discrepancies_update
  on public.shipment_discrepancies
  for update to authenticated
  using (
    private.is_org_member(
      organization_id,
      array['owner'::public.organization_role, 'admin'::public.organization_role, 'ops'::public.organization_role]
    )
  )
  with check (
    private.is_org_member(
      organization_id,
      array['owner'::public.organization_role, 'admin'::public.organization_role, 'ops'::public.organization_role]
    )
  );

commit;
