begin;

-- Margin-control foundation. These records are tenant-scoped and evidence-backed.
-- This migration does not claim to connect an external accounting system or issue
-- a Delivery Order/Telex Release. Release checks are an explicit fail-closed RPC
-- that a release workflow must call before performing the external release action.

create table if not exists public.shipment_financial_charge_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  charge_kind text not null check (charge_kind in (
    'quoted_freight','vendor_freight','fuel_surcharge','currency_adjustment',
    'peak_season_surcharge','chassis','port_storage','customs_inspection',
    'fumigation','demurrage','detention','handling','other'
  )),
  direction text not null check (direction in ('customer_quote','vendor_invoice','pass_through','customer_invoice')),
  description text not null check (length(btrim(description)) between 2 and 500),
  amount numeric(18,4) not null check (amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  reference_number text check (reference_number is null or length(reference_number) <= 160),
  source_document_id uuid,
  evidence_note text check (evidence_note is null or length(evidence_note) <= 2000),
  customer_billed boolean not null default false,
  customer_invoice_reference text check (customer_invoice_reference is null or length(customer_invoice_reference) <= 160),
  incurred_at timestamptz,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipment_financial_charge_items_shipment_fk
    foreign key (organization_id, shipment_id)
    references public.shipments (organization_id, id) on delete cascade,
  constraint shipment_financial_charge_items_document_fk
    foreign key (organization_id, source_document_id)
    references public.documents (organization_id, id) on delete set null (source_document_id)
);

create index if not exists idx_financial_charge_items_shipment
  on public.shipment_financial_charge_items (organization_id, shipment_id, direction, created_at desc);
create index if not exists idx_financial_charge_items_unbilled
  on public.shipment_financial_charge_items (organization_id, customer_billed, created_at desc)
  where direction = 'pass_through' and customer_billed = false;

alter table public.shipment_financial_charge_items enable row level security;
alter table public.shipment_financial_charge_items force row level security;

drop policy if exists financial_charge_items_member_read on public.shipment_financial_charge_items;
create policy financial_charge_items_member_read
  on public.shipment_financial_charge_items for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists financial_charge_items_operator_insert on public.shipment_financial_charge_items;
create policy financial_charge_items_operator_insert
  on public.shipment_financial_charge_items for insert to authenticated
  with check (
    recorded_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[])
  );

drop policy if exists financial_charge_items_operator_update on public.shipment_financial_charge_items;
create policy financial_charge_items_operator_update
  on public.shipment_financial_charge_items for update to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[]))
  with check (private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[]));

revoke all on public.shipment_financial_charge_items from anon;
grant select, insert, update on public.shipment_financial_charge_items to authenticated;

create table if not exists public.organization_customer_credit_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_reference text not null check (length(btrim(customer_reference)) between 2 and 180),
  normalized_customer_reference text not null check (length(normalized_customer_reference) between 2 and 180),
  credit_limit numeric(18,4) not null check (credit_limit >= 0),
  outstanding_balance numeric(18,4) not null check (outstanding_balance >= 0),
  overdue_balance numeric(18,4) not null check (overdue_balance >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  source_system text not null check (length(btrim(source_system)) between 2 and 100),
  source_reference text check (source_reference is null or length(source_reference) <= 180),
  last_synced_at timestamptz not null,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, normalized_customer_reference),
  unique (organization_id, id)
);

create index if not exists idx_customer_credit_accounts_lookup
  on public.organization_customer_credit_accounts (organization_id, normalized_customer_reference);

alter table public.organization_customer_credit_accounts enable row level security;
alter table public.organization_customer_credit_accounts force row level security;

drop policy if exists customer_credit_accounts_finance_read on public.organization_customer_credit_accounts;
create policy customer_credit_accounts_finance_read
  on public.organization_customer_credit_accounts for select to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','finance']::public.organization_role[]));

drop policy if exists customer_credit_accounts_finance_write on public.organization_customer_credit_accounts;
create policy customer_credit_accounts_finance_write
  on public.organization_customer_credit_accounts for all to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','finance']::public.organization_role[]))
  with check (
    updated_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','finance']::public.organization_role[])
  );

revoke all on public.organization_customer_credit_accounts from anon;
grant select, insert, update, delete on public.organization_customer_credit_accounts to authenticated;

create table if not exists public.shipment_financial_release_decisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  customer_reference text not null check (length(btrim(customer_reference)) between 2 and 180),
  release_type text not null check (release_type in ('delivery_order','telex_release')),
  decision text not null check (decision in ('held','approved_override')),
  reason text not null check (length(btrim(reason)) between 10 and 2000),
  credit_account_id uuid,
  credit_limit_snapshot numeric(18,4),
  outstanding_snapshot numeric(18,4),
  overdue_snapshot numeric(18,4),
  shipment_amount numeric(18,4) not null check (shipment_amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  decided_by uuid not null references auth.users(id) on delete restrict,
  decided_at timestamptz not null default now(),
  constraint shipment_financial_release_decisions_shipment_fk
    foreign key (organization_id, shipment_id)
    references public.shipments (organization_id, id) on delete cascade,
  constraint shipment_financial_release_decisions_credit_fk
    foreign key (organization_id, credit_account_id)
    references public.organization_customer_credit_accounts (organization_id, id) on delete set null (credit_account_id)
);

create index if not exists idx_financial_release_decisions_shipment
  on public.shipment_financial_release_decisions (organization_id, shipment_id, decided_at desc);

alter table public.shipment_financial_release_decisions enable row level security;
alter table public.shipment_financial_release_decisions force row level security;

drop policy if exists financial_release_decisions_finance_read on public.shipment_financial_release_decisions;
create policy financial_release_decisions_finance_read
  on public.shipment_financial_release_decisions for select to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','finance']::public.organization_role[]));

revoke all on public.shipment_financial_release_decisions from anon, authenticated;
grant select on public.shipment_financial_release_decisions to authenticated;

create or replace function private.prevent_kyrqen_financial_release_decision_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  raise exception using errcode = '55000', message = 'Financial release decisions are immutable audit records.';
end;
$function$;

revoke all on function private.prevent_kyrqen_financial_release_decision_mutation() from public, anon, authenticated;
drop trigger if exists financial_release_decisions_immutable on public.shipment_financial_release_decisions;
create trigger financial_release_decisions_immutable
  before update or delete on public.shipment_financial_release_decisions
  for each row execute function private.prevent_kyrqen_financial_release_decision_mutation();

create or replace function public.evaluate_kyrqen_shipment_release_gate(
  p_shipment_id uuid,
  p_customer_reference text,
  p_release_type text,
  p_shipment_amount numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_org_id uuid;
  v_account public.organization_customer_credit_accounts%rowtype;
  v_override public.shipment_financial_release_decisions%rowtype;
  v_normalized text;
  v_reason text;
  v_allowed boolean := false;
begin
  if auth.uid() is null or p_shipment_id is null
     or p_release_type not in ('delivery_order','telex_release')
     or p_shipment_amount is null or p_shipment_amount < 0
     or p_currency !~ '^[A-Z]{3}$'
     or length(btrim(coalesce(p_customer_reference, ''))) < 2 then
    raise exception using errcode = '22023', message = 'Release-gate request is invalid.';
  end if;

  select s.organization_id into v_org_id
    from public.shipments s
   where s.id = p_shipment_id;
  if not found or not private.is_org_member(v_org_id) then
    raise exception using errcode = '42501', message = 'Shipment is unavailable to this workspace member.';
  end if;

  v_normalized := upper(regexp_replace(btrim(p_customer_reference), '[^A-Za-z0-9]+', ' ', 'g'));

  select * into v_account
    from public.organization_customer_credit_accounts a
   where a.organization_id = v_org_id
     and a.normalized_customer_reference = v_normalized
   limit 1;

  if not found then
    v_reason := 'No verified customer credit profile exists. Finance review is required.';
  elsif v_account.last_synced_at < now() - interval '24 hours' then
    v_reason := 'Credit profile is stale. Refresh the finance source before release.';
  elsif v_account.currency <> p_currency then
    v_reason := 'Credit profile currency does not match the shipment currency.';
  elsif v_account.overdue_balance > 0 then
    v_reason := 'Customer has overdue receivables.';
  elsif v_account.outstanding_balance + p_shipment_amount > v_account.credit_limit then
    v_reason := 'Shipment exposure would exceed the approved customer credit limit.';
  else
    v_allowed := true;
    v_reason := 'Credit profile is current and within the configured limit.';
  end if;

  if not v_allowed then
    select * into v_override
      from public.shipment_financial_release_decisions d
     where d.organization_id = v_org_id
       and d.shipment_id = p_shipment_id
       and d.customer_reference = p_customer_reference
       and d.release_type = p_release_type
       and d.decision = 'approved_override'
     order by d.decided_at desc
     limit 1;
    if found then
      v_allowed := true;
      v_reason := 'Finance-approved release override: ' || v_override.reason;
    end if;
  end if;

  return jsonb_build_object(
    'allowed', v_allowed,
    'decision', case when v_allowed then 'approved' else 'held' end,
    'reason', v_reason,
    'credit_account_id', v_account.id,
    'credit_limit', v_account.credit_limit,
    'outstanding_balance', v_account.outstanding_balance,
    'overdue_balance', v_account.overdue_balance,
    'currency', v_account.currency,
    'last_synced_at', v_account.last_synced_at,
    'release_type', p_release_type,
    'shipment_id', p_shipment_id
  );
end;
$function$;

revoke all on function public.evaluate_kyrqen_shipment_release_gate(uuid,text,text,numeric,text) from public, anon;
grant execute on function public.evaluate_kyrqen_shipment_release_gate(uuid,text,text,numeric,text) to authenticated;

create or replace function public.approve_kyrqen_financial_release_override(
  p_shipment_id uuid,
  p_customer_reference text,
  p_release_type text,
  p_shipment_amount numeric,
  p_currency text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_org_id uuid;
  v_account public.organization_customer_credit_accounts%rowtype;
  v_user_id uuid := auth.uid();
  v_id uuid;
begin
  if v_user_id is null or p_shipment_id is null
     or p_release_type not in ('delivery_order','telex_release')
     or p_shipment_amount is null or p_shipment_amount < 0
     or p_currency !~ '^[A-Z]{3}$'
     or length(btrim(coalesce(p_customer_reference, ''))) < 2
     or length(btrim(coalesce(p_reason, ''))) not between 10 and 2000 then
    raise exception using errcode = '22023', message = 'Finance override request is invalid.';
  end if;

  select s.organization_id into v_org_id
    from public.shipments s where s.id = p_shipment_id;
  if not found or not private.is_org_member(v_org_id, array['owner','admin','org_admin','finance']::public.organization_role[]) then
    raise exception using errcode = '42501', message = 'Finance approval role is required.';
  end if;

  select * into v_account
    from public.organization_customer_credit_accounts a
   where a.organization_id = v_org_id
     and a.normalized_customer_reference = upper(regexp_replace(btrim(p_customer_reference), '[^A-Za-z0-9]+', ' ', 'g'))
   limit 1;

  insert into public.shipment_financial_release_decisions (
    organization_id, shipment_id, customer_reference, release_type, decision, reason,
    credit_account_id, credit_limit_snapshot, outstanding_snapshot, overdue_snapshot,
    shipment_amount, currency, decided_by
  ) values (
    v_org_id, p_shipment_id, p_customer_reference, p_release_type, 'approved_override', btrim(p_reason),
    v_account.id, v_account.credit_limit, v_account.outstanding_balance, v_account.overdue_balance,
    p_shipment_amount, p_currency, v_user_id
  ) returning id into v_id;

  return jsonb_build_object('decision_id', v_id, 'decision', 'approved_override', 'shipment_id', p_shipment_id);
end;
$function$;

revoke all on function public.approve_kyrqen_financial_release_override(uuid,text,text,numeric,text,text) from public, anon;
grant execute on function public.approve_kyrqen_financial_release_override(uuid,text,text,numeric,text,text) to authenticated;

comment on table public.shipment_financial_charge_items is
  'Tenant-scoped evidence ledger for quoted, vendor, pass-through and customer-invoiced shipment charges. Amounts are not inferred from unverified documents.';
comment on table public.organization_customer_credit_accounts is
  'Tenant-scoped credit snapshots. last_synced_at is mandatory; release evaluation fails closed when the profile is missing or older than 24 hours.';
comment on function public.evaluate_kyrqen_shipment_release_gate(uuid,text,text,numeric,text) is
  'Fail-closed credit gate for D/O and telex release decisions. The actual release workflow must call this RPC before issuing release instructions.';
comment on function public.approve_kyrqen_financial_release_override(uuid,text,text,numeric,text,text) is
  'Creates an immutable finance-authorized override record; does not itself issue cargo release.';

commit;
