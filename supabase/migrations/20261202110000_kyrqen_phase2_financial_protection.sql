begin;

-- Phase 2: source-attributed compliance rules, tariff catalogues and free-time controls.
-- All customer-provided reference data is tenant scoped; no government dataset is copied here.

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create table if not exists public.organization_trade_risk_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  subject_type text not null check (subject_type in ('entity','vessel','port','country')),
  rule_kind text not null check (rule_kind in ('sanctions','restricted_port','restricted_country','internal_watchlist')),
  match_value text not null check (length(btrim(match_value)) between 2 and 250),
  normalized_value text not null check (length(normalized_value) between 2 and 250),
  jurisdiction text,
  source_name text not null check (length(btrim(source_name)) between 2 and 160),
  source_url text check (source_url is null or source_url ~ '^https://[^[:space:]]+$'),
  source_version text not null check (length(btrim(source_version)) between 1 and 100),
  source_updated_at timestamptz,
  effective_from date,
  effective_until date,
  active boolean not null default true,
  review_note text,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_trade_risk_rules_effective_dates
    check (effective_until is null or effective_from is null or effective_until >= effective_from),
  constraint organization_trade_risk_rules_org_id_id_key unique (organization_id, id),
  constraint organization_trade_risk_rules_identity_key
    unique (organization_id, subject_type, rule_kind, normalized_value, source_name, source_version)
);

create index if not exists idx_trade_risk_rules_lookup
  on public.organization_trade_risk_rules (organization_id, subject_type, rule_kind, active, normalized_value);

alter table public.organization_trade_risk_rules enable row level security;
alter table public.organization_trade_risk_rules force row level security;

drop policy if exists trade_risk_rules_member_read on public.organization_trade_risk_rules;
create policy trade_risk_rules_member_read
  on public.organization_trade_risk_rules for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists trade_risk_rules_operator_insert on public.organization_trade_risk_rules;
create policy trade_risk_rules_operator_insert
  on public.organization_trade_risk_rules for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator']::public.organization_role[])
  );

drop policy if exists trade_risk_rules_operator_update on public.organization_trade_risk_rules;
create policy trade_risk_rules_operator_update
  on public.organization_trade_risk_rules for update to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator']::public.organization_role[]))
  with check (
    updated_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator']::public.organization_role[])
  );

drop policy if exists trade_risk_rules_admin_delete on public.organization_trade_risk_rules;
create policy trade_risk_rules_admin_delete
  on public.organization_trade_risk_rules for delete to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin']::public.organization_role[]));

revoke all on public.organization_trade_risk_rules from anon;
grant select, insert, update, delete on public.organization_trade_risk_rules to authenticated;

create table if not exists public.organization_tariff_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  jurisdiction text not null check (jurisdiction ~ '^[A-Z]{2}$'),
  tariff_code text not null check (tariff_code ~ '^[0-9]{6}([0-9]{2}){0,3}$'),
  hs6 text generated always as (substring(tariff_code from 1 for 6)) stored,
  description text not null check (length(btrim(description)) between 5 and 1000),
  duty_rate numeric(12,6) check (duty_rate is null or duty_rate between 0 and 1000),
  duty_type text not null default 'unknown' check (duty_type in ('ad_valorem','specific','compound','unknown')),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  effective_from date not null,
  effective_until date,
  source_name text not null check (length(btrim(source_name)) between 2 and 160),
  source_url text not null check (source_url ~ '^https://[^[:space:]]+$'),
  source_version text not null check (length(btrim(source_version)) between 1 and 100),
  license_attestation text not null check (length(btrim(license_attestation)) between 20 and 2000),
  rights_confirmed_by uuid not null references auth.users(id) on delete restrict,
  rights_confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint organization_tariff_entries_effective_dates
    check (effective_until is null or effective_until >= effective_from),
  constraint organization_tariff_entries_org_id_id_key unique (organization_id, id),
  constraint organization_tariff_entries_identity_key
    unique (organization_id, jurisdiction, tariff_code, effective_from, source_version)
);

create index if not exists idx_tariff_entries_jurisdiction_hs6_effective
  on public.organization_tariff_entries (organization_id, jurisdiction, hs6, effective_from desc);

alter table public.organization_tariff_entries enable row level security;
alter table public.organization_tariff_entries force row level security;

drop policy if exists tariff_entries_member_read on public.organization_tariff_entries;
create policy tariff_entries_member_read
  on public.organization_tariff_entries for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists tariff_entries_operator_insert on public.organization_tariff_entries;
create policy tariff_entries_operator_insert
  on public.organization_tariff_entries for insert to authenticated
  with check (
    rights_confirmed_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[])
  );

drop policy if exists tariff_entries_operator_update on public.organization_tariff_entries;
create policy tariff_entries_operator_update
  on public.organization_tariff_entries for update to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[]))
  with check (
    rights_confirmed_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[])
  );

revoke all on public.organization_tariff_entries from anon;
grant select, insert, update on public.organization_tariff_entries to authenticated;

create table if not exists public.shipment_free_time_watches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  source_document_id uuid,
  container_number text,
  charge_type text not null check (charge_type in ('demurrage','detention','combined')),
  start_event_type text not null check (start_event_type in ('eta','ata','discharge','availability','operator_confirmed')),
  start_at timestamptz not null,
  free_time_expires_at timestamptz not null,
  free_days integer check (free_days is null or free_days between 0 and 90),
  timezone text not null default 'UTC',
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  daily_rate_tiers jsonb not null default '[]'::jsonb
    check (jsonb_typeof(daily_rate_tiers) = 'array' and pg_catalog.jsonb_array_length(daily_rate_tiers) <= 12),
  terms_reference text check (terms_reference is null or length(terms_reference) <= 1000),
  note text check (note is null or length(note) <= 2000),
  status text not null default 'active' check (status in ('active','paused','closed')),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipment_free_time_watches_expiry_after_start check (free_time_expires_at >= start_at),
  constraint shipment_free_time_watches_org_id_id_key unique (organization_id, id),
  constraint shipment_free_time_watches_org_shipment_fk
    foreign key (organization_id, shipment_id)
    references public.shipments (organization_id, id) on delete cascade,
  constraint shipment_free_time_watches_org_document_fk
    foreign key (organization_id, source_document_id)
    references public.documents (organization_id, id) on delete set null (source_document_id)
);

create index if not exists idx_free_time_watches_org_status_expiry
  on public.shipment_free_time_watches (organization_id, status, free_time_expires_at);
create index if not exists idx_free_time_watches_shipment_container
  on public.shipment_free_time_watches (organization_id, shipment_id, container_number);

alter table public.shipment_free_time_watches enable row level security;
alter table public.shipment_free_time_watches force row level security;

drop policy if exists free_time_watches_member_read on public.shipment_free_time_watches;
create policy free_time_watches_member_read
  on public.shipment_free_time_watches for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists free_time_watches_operator_insert on public.shipment_free_time_watches;
create policy free_time_watches_operator_insert
  on public.shipment_free_time_watches for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[])
  );

drop policy if exists free_time_watches_operator_update on public.shipment_free_time_watches;
create policy free_time_watches_operator_update
  on public.shipment_free_time_watches for update to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[]))
  with check (
    updated_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','finance']::public.organization_role[])
  );

revoke all on public.shipment_free_time_watches from anon;
grant select, insert, update on public.shipment_free_time_watches to authenticated;

create table if not exists public.shipment_free_time_alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  watch_id uuid not null,
  stage text not null check (stage in ('48h','24h','charge_started')),
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users(id) on delete set null,
  constraint shipment_free_time_alerts_watch_stage_key unique (watch_id, stage),
  constraint shipment_free_time_alerts_org_watch_fk
    foreign key (organization_id, watch_id)
    references public.shipment_free_time_watches (organization_id, id) on delete cascade,
  constraint shipment_free_time_alerts_org_shipment_fk
    foreign key (organization_id, shipment_id)
    references public.shipments (organization_id, id) on delete cascade
);

create index if not exists idx_free_time_alerts_org_created
  on public.shipment_free_time_alerts (organization_id, created_at desc);
create index if not exists idx_free_time_alerts_unacknowledged
  on public.shipment_free_time_alerts (organization_id, due_at)
  where acknowledged_at is null;

alter table public.shipment_free_time_alerts enable row level security;
alter table public.shipment_free_time_alerts force row level security;

drop policy if exists free_time_alerts_member_read on public.shipment_free_time_alerts;
create policy free_time_alerts_member_read
  on public.shipment_free_time_alerts for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists free_time_alerts_operator_ack on public.shipment_free_time_alerts;
create policy free_time_alerts_operator_ack
  on public.shipment_free_time_alerts for update to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','junior_clerk','finance']::public.organization_role[]))
  with check (
    acknowledged_by = (select auth.uid())
    and acknowledged_at is not null
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator','junior_clerk','finance']::public.organization_role[])
  );

revoke all on public.shipment_free_time_alerts from anon;
grant select, update on public.shipment_free_time_alerts to authenticated;

create or replace function private.prevent_kyrqen_free_time_alert_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE'
     and old.organization_id = new.organization_id
     and old.shipment_id = new.shipment_id
     and old.watch_id = new.watch_id
     and old.stage = new.stage
     and old.due_at = new.due_at
     and old.created_at = new.created_at
     and old.id = new.id
     and old.acknowledged_at is null
     and new.acknowledged_at is not null
     and new.acknowledged_by = (select auth.uid()) then
    return new;
  end if;
  raise exception 'Free-time alert history is append-only except for one acknowledgement.';
end;
$function$;

revoke all on function private.prevent_kyrqen_free_time_alert_mutation() from public, anon, authenticated;
drop trigger if exists shipment_free_time_alerts_guard_update on public.shipment_free_time_alerts;
create trigger shipment_free_time_alerts_guard_update
  before update on public.shipment_free_time_alerts
  for each row execute function private.prevent_kyrqen_free_time_alert_mutation();

create or replace function private.generate_kyrqen_free_time_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inserted integer := 0;
begin
  insert into public.shipment_free_time_alerts (
    organization_id, shipment_id, watch_id, stage, due_at
  )
  select
    watch.organization_id,
    watch.shipment_id,
    watch.id,
    stage.stage,
    watch.free_time_expires_at
  from public.shipment_free_time_watches as watch
  cross join lateral (
    values
      ('48h'::text, interval '48 hours'),
      ('24h'::text, interval '24 hours'),
      ('charge_started'::text, interval '0 hours')
  ) as stage(stage, horizon)
  where watch.status = 'active'
    and watch.free_time_expires_at <= pg_catalog.now() + stage.horizon
  on conflict (watch_id, stage) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$function$;

revoke all on function private.generate_kyrqen_free_time_alerts() from public, anon, authenticated;
grant execute on function private.generate_kyrqen_free_time_alerts() to postgres;

do $cron$
begin
  if not exists (
    select 1 from cron.job where jobname = 'kyrqen-free-time-alerts'
  ) then
    perform cron.schedule(
      'kyrqen-free-time-alerts',
      '*/15 * * * *',
      'select private.generate_kyrqen_free_time_alerts();'
    );
  end if;
end;
$cron$;

comment on table public.organization_trade_risk_rules is
  'Tenant-managed, source-attributed trade risk rules. Matches are leads for human review, not legal sanctions determinations.';
comment on table public.organization_tariff_entries is
  'Tenant-supplied, licence-attested tariff catalogue. Rates and national extensions are effective-date and source specific.';
comment on table public.shipment_free_time_watches is
  'Operator-confirmed free-time milestones and expiry times; no carrier/terminal free time is inferred.';
comment on table public.shipment_free_time_alerts is
  'Idempotent in-app 48h, 24h and charge-start alerts generated by Supabase Cron.';

commit;
