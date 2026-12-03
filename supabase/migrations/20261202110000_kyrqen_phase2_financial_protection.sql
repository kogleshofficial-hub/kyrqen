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
  license_attestation text not null check (length(btrim(license_attestation)) between 20 and 2000),
  rights_confirmed_by uuid not null references auth.users(id) on delete restrict,
  rights_confirmed_at timestamptz not null default now(),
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

create table if not exists public.organization_trade_risk_rule_versions (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);

insert into public.organization_trade_risk_rule_versions (organization_id, revision)
select id, 0 from public.organizations
on conflict (organization_id) do nothing;

alter table public.organization_trade_risk_rule_versions enable row level security;
alter table public.organization_trade_risk_rule_versions force row level security;

drop policy if exists trade_risk_rule_versions_member_read on public.organization_trade_risk_rule_versions;
create policy trade_risk_rule_versions_member_read
  on public.organization_trade_risk_rule_versions for select to authenticated
  using (private.is_org_member(organization_id));

revoke all on public.organization_trade_risk_rule_versions from anon, authenticated;
grant select on public.organization_trade_risk_rule_versions to authenticated;

create or replace function private.bump_kyrqen_trade_risk_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_organization_id uuid := coalesce(new.organization_id, old.organization_id);
begin
  insert into public.organization_trade_risk_rule_versions (organization_id, revision, updated_at)
  values (v_organization_id, 1, pg_catalog.now())
  on conflict (organization_id) do update
    set revision = public.organization_trade_risk_rule_versions.revision + 1,
        updated_at = pg_catalog.now();
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

revoke all on function private.bump_kyrqen_trade_risk_revision() from public, anon, authenticated;
drop trigger if exists organization_trade_risk_rules_revision on public.organization_trade_risk_rules;
create trigger organization_trade_risk_rules_revision
  after insert or update or delete on public.organization_trade_risk_rules
  for each row execute function private.bump_kyrqen_trade_risk_revision();

create or replace function private.ensure_kyrqen_trade_risk_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.organization_trade_risk_rule_versions (organization_id, revision)
  values (new.id, 0)
  on conflict (organization_id) do nothing;
  return new;
end;
$function$;

revoke all on function private.ensure_kyrqen_trade_risk_revision() from public, anon, authenticated;
drop trigger if exists organizations_trade_risk_revision on public.organizations;
create trigger organizations_trade_risk_revision
  after insert on public.organizations
  for each row execute function private.ensure_kyrqen_trade_risk_revision();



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
    and rights_confirmed_by = (select auth.uid())
    and private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator']::public.organization_role[])
  );

drop policy if exists trade_risk_rules_operator_update on public.organization_trade_risk_rules;
create policy trade_risk_rules_operator_update
  on public.organization_trade_risk_rules for update to authenticated
  using (private.is_org_member(organization_id, array['owner','admin','org_admin','ops','senior_operator']::public.organization_role[]))
  with check (
    updated_by = (select auth.uid())
    and rights_confirmed_by = (select auth.uid())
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
  tariff_code text not null check (tariff_code ~ '^[0-9]{6}([0-9]{2}){0,2}$'),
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

-- A potential restriction hit requires a documented, authorized human disposition.
create unique index if not exists document_customs_preflight_runs_org_id_key
  on public.document_customs_preflight_runs (organization_id, id);

-- Bind each immutable preflight run to the exact extracted values and source evidence
-- that existed when the reviewer requested it. A subsequent edit makes the old run stale.
alter table public.document_customs_preflight_runs
  add column if not exists extraction_fingerprint text,
  add column if not exists risk_reference_revision bigint;

create or replace function private.capture_kyrqen_preflight_fingerprint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_extracted jsonb;
  v_evidence jsonb;
  v_shipment_id uuid;
  v_review_status text;
  v_risk_revision bigint;
begin
  select d.extracted_data, d.field_evidence, d.shipment_id, d.extraction_review_status
    into v_extracted, v_evidence, v_shipment_id, v_review_status
    from public.documents as d
   where d.id = new.document_id
     and d.organization_id = new.organization_id
   for share;

  if not found or v_review_status <> 'pending' or v_shipment_id is not null then
    raise exception using errcode = '55000',
      message = 'Customs preflight can only be recorded for an accessible pending, uncommitted draft document.';
  end if;

  select revision into v_risk_revision
    from public.organization_trade_risk_rule_versions
   where organization_id = new.organization_id
   for share;

  if not found or new.risk_reference_revision is distinct from v_risk_revision then
    raise exception using errcode = '40001',
      message = 'Trade-risk reference data changed while preflight was being recorded. Run the preflight again.';
  end if;

  if new.extraction_fingerprint is not null
     and new.extraction_fingerprint is distinct from pg_catalog.md5(
       coalesce(v_extracted::text, 'null') || '|' || coalesce(v_evidence::text, 'null')
     ) then
    raise exception using errcode = '40001',
      message = 'The draft changed while customs preflight was being recorded. Reload the saved document and rerun preflight.';
  end if;

  new.extraction_fingerprint := pg_catalog.md5(
    coalesce(v_extracted::text, 'null') || '|' || coalesce(v_evidence::text, 'null')
  );
  return new;
end;
$function$;

revoke all on function private.capture_kyrqen_preflight_fingerprint() from public, anon, authenticated;
revoke insert on public.document_customs_preflight_runs from authenticated;
drop trigger if exists document_customs_preflight_runs_capture_fingerprint on public.document_customs_preflight_runs;
create trigger document_customs_preflight_runs_capture_fingerprint
  before insert on public.document_customs_preflight_runs
  for each row execute function private.capture_kyrqen_preflight_fingerprint();

create table if not exists public.document_trade_risk_decisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  document_id uuid not null,
  preflight_run_id uuid not null,
  decision text not null check (decision in ('false_positive_cleared','escalated','confirmed_match')),
  decision_note text not null check (length(btrim(decision_note)) between 20 and 2000),
  decided_by uuid not null references auth.users(id) on delete restrict,
  decided_at timestamptz not null default now(),
  constraint document_trade_risk_decisions_org_doc_fk
    foreign key (organization_id, document_id)
    references public.documents (organization_id, id) on delete restrict,
  constraint document_trade_risk_decisions_org_run_fk
    foreign key (organization_id, preflight_run_id)
    references public.document_customs_preflight_runs (organization_id, id) on delete restrict
);

create index if not exists idx_trade_risk_decisions_org_document
  on public.document_trade_risk_decisions (organization_id, document_id, decided_at desc);
create index if not exists idx_trade_risk_decisions_latest_per_run
  on public.document_trade_risk_decisions (preflight_run_id, decided_at desc);

alter table public.document_trade_risk_decisions enable row level security;
alter table public.document_trade_risk_decisions force row level security;

drop policy if exists trade_risk_decisions_member_read on public.document_trade_risk_decisions;
create policy trade_risk_decisions_member_read
  on public.document_trade_risk_decisions for select to authenticated
  using (private.is_org_member(organization_id));

revoke all on public.document_trade_risk_decisions from anon, authenticated;
grant select on public.document_trade_risk_decisions to authenticated;

create or replace function private.guard_trade_risk_decision_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if pg_catalog.current_setting('kyrqen.trade_risk_rpc', true) is distinct from 'on' then
    raise exception using errcode = '42501',
      message = 'Trade-risk decisions must be recorded through the audited review action.';
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_trade_risk_decision_insert() from public, anon, authenticated;
drop trigger if exists document_trade_risk_decisions_rpc_guard on public.document_trade_risk_decisions;
create trigger document_trade_risk_decisions_rpc_guard
  before insert on public.document_trade_risk_decisions
  for each row execute function private.guard_trade_risk_decision_insert();

create or replace function private.record_kyrqen_trade_risk_decision_impl(
  p_preflight_run_id uuid,
  p_decision text,
  p_decision_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_run public.document_customs_preflight_runs%rowtype;
  v_document public.documents%rowtype;
  v_risk_revision bigint;
  v_note text := pg_catalog.btrim(coalesce(p_decision_note, ''));
  v_result public.document_trade_risk_decisions%rowtype;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if p_preflight_run_id is null then
    raise exception using errcode = '22023', message = 'A preflight run identifier is required.';
  end if;
  if p_decision not in ('false_positive_cleared','escalated','confirmed_match') then
    raise exception using errcode = '22023', message = 'Unsupported trade-risk decision.';
  end if;
  if pg_catalog.length(v_note) not between 20 and 2000 then
    raise exception using errcode = '22023', message = 'Record the evidence reviewed in a note of 20–2,000 characters.';
  end if;

  select r.* into v_run
    from public.document_customs_preflight_runs as r
   where r.id = p_preflight_run_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Preflight run not found.';
  end if;

  if not private.is_org_member(
    v_run.organization_id,
    array['owner','admin','org_admin','senior_operator']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your role cannot decide a potential trade-risk match.';
  end if;

  select r.* into v_run
    from public.document_customs_preflight_runs as r
   where r.id = p_preflight_run_id
   for update;

  select d.* into v_document
    from public.documents as d
   where d.id = v_run.document_id
     and d.organization_id = v_run.organization_id
   for share;
  if not found or v_document.extraction_review_status <> 'pending' or v_document.shipment_id is not null then
    raise exception using errcode = '55000', message = 'Trade-risk decisions can only be recorded against a pending, uncommitted document.';
  end if;

  select revision into v_risk_revision
    from public.organization_trade_risk_rule_versions
   where organization_id = v_run.organization_id
   for share;
  if not found
     or v_run.risk_reference_revision is distinct from v_risk_revision
     or v_run.extraction_fingerprint is distinct from pg_catalog.md5(
       coalesce(v_document.extracted_data::text, 'null') || '|'
       || coalesce(v_document.field_evidence::text, 'null')
     ) then
    raise exception using errcode = '40001',
      message = 'This preflight is stale because the document or trade-risk references changed. Rerun preflight before recording a disposition.';
  end if;

  if not exists (
    select 1
      from pg_catalog.jsonb_array_elements(v_run.findings) as finding(value)
     where finding.value ->> 'code' in (
       'SANCTIONS_POTENTIAL_MATCH',
       'RESTRICTED_PORT_POTENTIAL_MATCH',
       'RESTRICTED_COUNTRY_POTENTIAL_MATCH',
       'INTERNAL_TRADE_WATCHLIST_MATCH'
     )
  ) then
    raise exception using errcode = '55000', message = 'This preflight run has no recorded potential trade-risk match.';
  end if;

  perform pg_catalog.set_config('kyrqen.trade_risk_rpc', 'on', true);
  insert into public.document_trade_risk_decisions (
    organization_id, document_id, preflight_run_id, decision, decision_note, decided_by
  ) values (
    v_run.organization_id, v_run.document_id, v_run.id, p_decision, v_note, v_actor
  )
  returning * into v_result;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_run.organization_id, v_actor, 'document.trade_risk_review_decided',
    'document', v_run.document_id,
    pg_catalog.jsonb_build_object(
      'preflight_run_id', v_run.id,
      'decision', p_decision,
      'decision_note', v_note
    )
  );

  return pg_catalog.jsonb_build_object(
    'decision_id', v_result.id,
    'document_id', v_result.document_id,
    'preflight_run_id', v_result.preflight_run_id,
    'decision', v_result.decision,
    'decided_at', v_result.decided_at
  );
end;
$function$;

revoke all on function private.record_kyrqen_trade_risk_decision_impl(uuid,text,text) from public, anon, authenticated;

create or replace function public.record_kyrqen_trade_risk_decision(
  p_preflight_run_id uuid,
  p_decision text,
  p_decision_note text
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select private.record_kyrqen_trade_risk_decision_impl(
    p_preflight_run_id, p_decision, p_decision_note
  );
$function$;

revoke all on function public.record_kyrqen_trade_risk_decision(uuid,text,text) from public, anon;
grant execute on function public.record_kyrqen_trade_risk_decision(uuid,text,text) to authenticated;

-- A recorded potential sanctions/restricted-party/port hit blocks the shipment
-- approval transaction until an authorized reviewer records a documented false-positive clearance.
do $trade_risk_guard$
declare
  v_definition text;
  v_marker text := '  if p_decision = ''reject'' then';
  v_guard text := $guard$
  if p_decision = 'approve' then
    if not exists (
      select 1
        from public.document_customs_preflight_runs as preflight
       where preflight.organization_id = v_document.organization_id
         and preflight.document_id = v_document.id
         and preflight.extraction_fingerprint = pg_catalog.md5(
           coalesce(v_document.extracted_data::text, 'null') || '|'
           || coalesce(v_document.field_evidence::text, 'null')
         )
         and preflight.risk_reference_revision = coalesce((
           select revision
             from public.organization_trade_risk_rule_versions
            where organization_id = v_document.organization_id
         ), -1)
    ) then
      raise exception using errcode = '55000',
        message = 'Run customs preflight against the current saved draft before shipment approval.';
    end if;

    if exists (
      select 1
        from public.document_customs_preflight_runs as preflight
        cross join lateral pg_catalog.jsonb_array_elements(preflight.findings) as finding(value)
       where preflight.organization_id = v_document.organization_id
         and preflight.document_id = v_document.id
         and preflight.extraction_fingerprint = pg_catalog.md5(
           coalesce(v_document.extracted_data::text, 'null') || '|'
           || coalesce(v_document.field_evidence::text, 'null')
         )
         and preflight.risk_reference_revision = coalesce((
           select revision
             from public.organization_trade_risk_rule_versions
            where organization_id = v_document.organization_id
         ), -1)
         and (
           finding.value ->> 'severity' = 'critical'
           or finding.value ->> 'code' in (
             'SANCTIONS_POTENTIAL_MATCH',
             'RESTRICTED_PORT_POTENTIAL_MATCH',
             'RESTRICTED_COUNTRY_POTENTIAL_MATCH',
             'INTERNAL_TRADE_WATCHLIST_MATCH'
           )
         )
         and not (
           finding.value ->> 'code' in (
             'SANCTIONS_POTENTIAL_MATCH',
             'RESTRICTED_PORT_POTENTIAL_MATCH',
             'RESTRICTED_COUNTRY_POTENTIAL_MATCH',
             'INTERNAL_TRADE_WATCHLIST_MATCH'
           )
           and coalesce((
             select decision.decision
               from public.document_trade_risk_decisions as decision
              where decision.organization_id = preflight.organization_id
                and decision.document_id = preflight.document_id
                and decision.preflight_run_id = preflight.id
              order by decision.decided_at desc, decision.id desc
              limit 1
           ), '') = 'false_positive_cleared'
         )
    ) then
      raise exception using errcode = '55000',
        message = 'Critical customs preflight findings or potential trade-risk matches remain unresolved. Review the source and record authorized decisions before approval.';
    end if;
  end if;

$guard$;
begin
  v_definition := pg_catalog.pg_get_functiondef('private.review_kyrqen_document_impl(uuid,text)'::regprocedure);

  if pg_catalog.strpos(v_definition, 'TRADE_RISK_REVIEW_REQUIRED') = 0 then
    if pg_catalog.strpos(v_definition, v_marker) = 0 then
      raise exception 'Could not locate the approval insertion point in private.review_kyrqen_document_impl.';
    end if;
    v_definition := pg_catalog.replace(
      v_definition,
      v_marker,
      '  -- TRADE_RISK_REVIEW_REQUIRED: potential restriction matches need audited clearance.' || E'\\n'
      || v_guard
      || v_marker
    );
    execute v_definition;
  end if;
end;
$trade_risk_guard$;

create or replace function private.get_kyrqen_customs_preflight_state_impl(
  p_document_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_document public.documents%rowtype;
  v_run public.document_customs_preflight_runs%rowtype;
  v_fingerprint text;
  v_risk_revision bigint;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if p_document_id is null then
    raise exception using errcode = '22023', message = 'A document identifier is required.';
  end if;

  select d.* into v_document
    from public.documents as d
   where d.id = p_document_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;
  if not private.is_org_member(
    v_document.organization_id,
    array['owner','admin','org_admin','ops','senior_operator','junior_clerk','finance','viewer','auditor']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Workspace membership required.';
  end if;

  v_fingerprint := pg_catalog.md5(
    coalesce(v_document.extracted_data::text, 'null') || '|'
    || coalesce(v_document.field_evidence::text, 'null')
  );

  select revision into v_risk_revision
    from public.organization_trade_risk_rule_versions
   where organization_id = v_document.organization_id;
  if not found then v_risk_revision := -1; end if;

  select p.* into v_run
    from public.document_customs_preflight_runs as p
   where p.organization_id = v_document.organization_id
     and p.document_id = v_document.id
   order by p.created_at desc, p.id desc
   limit 1;

  if not found then
    return pg_catalog.jsonb_build_object(
      'document_id', v_document.id,
      'is_current', false,
      'run_id', null,
      'status', null,
      'findings', '[]'::jsonb,
      'created_at', null
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'document_id', v_document.id,
    'is_current', v_run.extraction_fingerprint = v_fingerprint
      and v_run.risk_reference_revision = v_risk_revision,
    'run_id', v_run.id,
    'status', v_run.status,
    'findings', v_run.findings,
    'created_at', v_run.created_at
  );
end;
$function$;

revoke all on function private.get_kyrqen_customs_preflight_state_impl(uuid) from public, anon, authenticated;

create or replace function public.get_kyrqen_customs_preflight_state(
  p_document_id uuid
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select private.get_kyrqen_customs_preflight_state_impl(p_document_id);
$function$;

revoke all on function public.get_kyrqen_customs_preflight_state(uuid) from public, anon;
grant execute on function public.get_kyrqen_customs_preflight_state(uuid) to authenticated;

create or replace function private.record_kyrqen_customs_preflight_impl(
  p_actor_id uuid,
  p_document_id uuid,
  p_engine text,
  p_engine_version text,
  p_score smallint,
  p_status text,
  p_findings jsonb,
  p_risk_reference_revision bigint,
  p_extracted_snapshot jsonb,
  p_evidence_snapshot jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := p_actor_id;
  v_document public.documents%rowtype;
  v_run public.document_customs_preflight_runs%rowtype;
  v_fingerprint text;
  v_current_risk_revision bigint;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if p_document_id is null
     or p_engine <> 'kyrqen-customs-preflight'
     or p_engine_version is null
     or p_score not between 0 and 100
     or p_status not in ('HOLD','REVIEW','READY_FOR_HUMAN_REVIEW')
     or p_risk_reference_revision is null
     or p_risk_reference_revision < 0
     or pg_catalog.jsonb_typeof(p_findings) <> 'array' then
    raise exception using errcode = '22023', message = 'Invalid customs preflight payload.';
  end if;

  select d.* into v_document
    from public.documents as d
   where d.id = p_document_id
   for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not exists (
    select 1
      from public.organization_members as membership
     where membership.organization_id = v_document.organization_id
       and membership.user_id = v_actor
       and membership.role = any(
         array['owner','admin','org_admin','ops','senior_operator','junior_clerk']::public.organization_role[]
       )
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot run customs preflight.';
  end if;

  if v_document.extraction_review_status <> 'pending' or v_document.shipment_id is not null then
    raise exception using errcode = '55000', message = 'Preflight is available only for pending, uncommitted draft documents.';
  end if;

  if v_document.extracted_data is distinct from p_extracted_snapshot
     or v_document.field_evidence is distinct from p_evidence_snapshot then
    raise exception using errcode = '40001',
      message = 'The draft changed while the preflight was being calculated. Reload and rerun the preflight.';
  end if;

  select revision into v_current_risk_revision
    from public.organization_trade_risk_rule_versions
   where organization_id = v_document.organization_id
   for share;

  if not found or v_current_risk_revision is distinct from p_risk_reference_revision then
    raise exception using errcode = '40001',
      message = 'Trade-risk reference data changed while preflight was being calculated. Reload and rerun preflight.';
  end if;

  v_fingerprint := pg_catalog.md5(
    coalesce(v_document.extracted_data::text, 'null') || '|'
    || coalesce(v_document.field_evidence::text, 'null')
  );

  insert into public.document_customs_preflight_runs (
    organization_id, document_id, executed_by, engine, engine_version,
    score, status, findings, extraction_fingerprint, risk_reference_revision
  ) values (
    v_document.organization_id, v_document.id, v_actor, p_engine, p_engine_version,
    p_score, p_status, p_findings, v_fingerprint, v_current_risk_revision
  )
  returning * into v_run;

  return pg_catalog.jsonb_build_object(
    'id', v_run.id,
    'document_id', v_run.document_id,
    'status', v_run.status,
    'score', v_run.score,
    'created_at', v_run.created_at,
    'extraction_fingerprint', v_run.extraction_fingerprint
  );
end;
$function$;

revoke all on function private.record_kyrqen_customs_preflight_impl(uuid,uuid,text,text,smallint,text,jsonb,bigint,jsonb,jsonb) from public, anon, authenticated;

create or replace function public.record_kyrqen_customs_preflight(
  p_actor_id uuid,
  p_document_id uuid,
  p_engine text,
  p_engine_version text,
  p_score smallint,
  p_status text,
  p_findings jsonb,
  p_risk_reference_revision bigint,
  p_extracted_snapshot jsonb,
  p_evidence_snapshot jsonb
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select private.record_kyrqen_customs_preflight_impl(
    p_actor_id, p_document_id, p_engine, p_engine_version, p_score, p_status, p_findings,
    p_risk_reference_revision, p_extracted_snapshot, p_evidence_snapshot
  );
$function$;

revoke all on function public.record_kyrqen_customs_preflight(uuid,uuid,text,text,smallint,text,jsonb,bigint,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.record_kyrqen_customs_preflight(uuid,uuid,text,text,smallint,text,jsonb,bigint,jsonb,jsonb) to service_role;

comment on table public.organization_trade_risk_rules is
  'Tenant-managed, source-attributed trade risk rules. Matches are leads for human review, not legal sanctions determinations.';
comment on table public.organization_tariff_entries is
  'Tenant-supplied, licence-attested tariff catalogue. Rates and national extensions are effective-date and source specific.';
comment on table public.shipment_free_time_watches is
  'Operator-confirmed free-time milestones and expiry times; no carrier/terminal free time is inferred.';
comment on table public.shipment_free_time_alerts is
  'Idempotent in-app 48h, 24h and charge-start alerts generated by Supabase Cron.';

commit;
