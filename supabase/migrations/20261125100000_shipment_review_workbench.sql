begin;

create table if not exists public.shipment_review_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  shipment_id uuid not null,
  document_id uuid,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in (
    'field_correction.proposed',
    'field_correction.accepted',
    'field_correction.rejected',
    'finding.resolved',
    'finding.accepted',
    'finding.false_positive'
  )),
  entity_type text not null check (entity_type in ('field_correction', 'discrepancy')),
  entity_id uuid not null,
  before_snapshot jsonb,
  after_snapshot jsonb,
  note text not null check (length(note) between 3 and 2000),
  created_at timestamptz not null default now(),
  constraint shipment_review_events_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete restrict,
  constraint shipment_review_events_document_org_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete restrict
);

create index if not exists idx_shipment_review_events_org_shipment_created
  on public.shipment_review_events(organization_id, shipment_id, created_at desc);

create index if not exists idx_shipment_review_events_org_entity_created
  on public.shipment_review_events(organization_id, entity_type, entity_id, created_at desc);

create table if not exists public.shipment_field_corrections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  document_id uuid not null,
  field_key text not null check (length(field_key) between 1 and 100),
  original_value jsonb,
  original_value_present boolean not null,
  proposed_value jsonb not null,
  source_evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(source_evidence) = 'object'),
  note text not null check (length(note) between 3 and 2000),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  created_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint shipment_field_corrections_shipment_org_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete restrict,
  constraint shipment_field_corrections_document_org_fk
    foreign key (organization_id, document_id)
    references public.documents(organization_id, id)
    on delete restrict,
  constraint shipment_field_corrections_review_state_check
    check (
      (status = 'pending' and reviewed_by is null and reviewed_at is null)
      or
      (status in ('accepted', 'rejected') and reviewed_by is not null and reviewed_at is not null)
    )
);

create index if not exists idx_shipment_field_corrections_org_shipment_created
  on public.shipment_field_corrections(organization_id, shipment_id, created_at desc);

create index if not exists idx_shipment_field_corrections_org_status
  on public.shipment_field_corrections(organization_id, status, created_at desc);

create unique index if not exists idx_shipment_field_corrections_one_pending_field
  on public.shipment_field_corrections(organization_id, document_id, field_key)
  where status = 'pending';

alter table public.shipment_review_events enable row level security;
alter table public.shipment_field_corrections enable row level security;

drop policy if exists shipment_review_events_select on public.shipment_review_events;
create policy shipment_review_events_select
  on public.shipment_review_events
  for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists shipment_field_corrections_select on public.shipment_field_corrections;
create policy shipment_field_corrections_select
  on public.shipment_field_corrections
  for select to authenticated
  using (private.is_org_member(organization_id));

revoke all on public.shipment_review_events, public.shipment_field_corrections from anon, authenticated;
grant select on public.shipment_review_events, public.shipment_field_corrections to authenticated;

create or replace function private.prevent_shipment_review_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception using
    errcode = '55000',
    message = 'Shipment review events are immutable and cannot be changed or deleted.';
end;
$function$;

revoke all on function private.prevent_shipment_review_event_mutation() from public, anon, authenticated;

drop trigger if exists shipment_review_events_immutable on public.shipment_review_events;
create trigger shipment_review_events_immutable
  before update or delete on public.shipment_review_events
  for each row execute function private.prevent_shipment_review_event_mutation();

create or replace function private.guard_shipment_field_correction_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    raise exception using
      errcode = '55000',
      message = 'Shipment field correction records cannot be deleted.';
  end if;

  if old.status <> 'pending'
     or new.status not in ('accepted', 'rejected')
     or new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.shipment_id is distinct from old.shipment_id
     or new.document_id is distinct from old.document_id
     or new.field_key is distinct from old.field_key
     or new.original_value is distinct from old.original_value
     or new.original_value_present is distinct from old.original_value_present
     or new.proposed_value is distinct from old.proposed_value
     or new.source_evidence is distinct from old.source_evidence
     or new.note is distinct from old.note
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception using
      errcode = '55000',
      message = 'Only the one-time decision state of a pending field correction may change.';
  end if;

  if new.reviewed_by is null or new.reviewed_at is null then
    raise exception using
      errcode = '23514',
      message = 'A field correction decision requires a reviewer and timestamp.';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_shipment_field_correction_mutation() from public, anon, authenticated;

drop trigger if exists shipment_field_corrections_guard on public.shipment_field_corrections;
create trigger shipment_field_corrections_guard
  before update or delete on public.shipment_field_corrections
  for each row execute function private.guard_shipment_field_correction_mutation();

create or replace function public.propose_shipment_field_correction(
  p_document_id uuid,
  p_field_key text,
  p_proposed_value jsonb,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_document public.documents%rowtype;
  v_actor uuid := (select auth.uid());
  v_correction_id uuid;
  v_source_evidence jsonb;
  v_original_value jsonb;
  v_original_present boolean;
  v_normalized_note text := pg_catalog.btrim(coalesce(p_note, ''));
  v_string_value text;
  v_numeric_value numeric;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null or p_field_key is null or p_proposed_value is null then
    raise exception using errcode = '22023', message = 'A document, field and proposed value are required.';
  end if;

  if pg_catalog.length(v_normalized_note) not between 3 and 2000 then
    raise exception using errcode = '22023', message = 'Provide a correction reason between 3 and 2000 characters.';
  end if;

  if p_field_key not in (
    'document_type',
    'bill_of_lading_number',
    'house_bill_of_lading_number',
    'booking_reference',
    'shipment_reference',
    'tracking_number',
    'carrier',
    'scac',
    'vessel_or_flight_number',
    'shipper',
    'consignee',
    'notify_party',
    'origin_port',
    'destination_port',
    'origin_unlocode',
    'destination_unlocode',
    'container_numbers',
    'gross_weight',
    'weight_unit',
    'net_weight',
    'net_weight_unit',
    'package_count',
    'package_unit',
    'measurement_cbm',
    'incoterms',
    'trade_terms',
    'freight_payment_terms',
    'declared_value',
    'declared_currency',
    'hs_codes',
    'cargo_description'
  ) then
    raise exception using errcode = '22023', message = 'This field is not eligible for manual correction.';
  end if;

  if p_field_key in ('container_numbers', 'hs_codes') then
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'array'
       or pg_catalog.jsonb_array_length(p_proposed_value) > 100
       or exists (
         select 1
         from pg_catalog.jsonb_array_elements(p_proposed_value) as element(value)
         where pg_catalog.jsonb_typeof(element.value) <> 'string'
           or pg_catalog.length(element.value #>> '{}') not between 1 and 120
       ) then
      raise exception using errcode = '22023', message = 'Container numbers and HS codes must be arrays of non-empty strings with at most 100 entries.';
    end if;
  elsif p_field_key in ('gross_weight', 'net_weight') then
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'number'
       or (p_proposed_value #>> '{}')::numeric <= 0
       or (p_proposed_value #>> '{}')::numeric > 1000000000 then
      raise exception using errcode = '22023', message = 'Weight corrections must be a positive numeric value.';
    end if;
  elsif p_field_key = 'measurement_cbm' then
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'number'
       or (p_proposed_value #>> '{}')::numeric < 0
       or (p_proposed_value #>> '{}')::numeric > 1000000000 then
      raise exception using errcode = '22023', message = 'CBM corrections must be a non-negative numeric value.';
    end if;
  elsif p_field_key = 'declared_value' then
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'number'
       or (p_proposed_value #>> '{}')::numeric < 0
       or (p_proposed_value #>> '{}')::numeric > 1000000000000 then
      raise exception using errcode = '22023', message = 'Declared-value corrections must be a non-negative numeric value.';
    end if;
  elsif p_field_key = 'package_count' then
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'number'
       or (p_proposed_value #>> '{}')::numeric < 0
       or (p_proposed_value #>> '{}')::numeric > 1000000000
       or pg_catalog.trunc((p_proposed_value #>> '{}')::numeric) <> (p_proposed_value #>> '{}')::numeric then
      raise exception using errcode = '22023', message = 'Package-count corrections must be a non-negative whole number.';
    end if;
  elsif p_field_key = 'document_type' then
    v_string_value := p_proposed_value #>> '{}';
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'string'
       or v_string_value not in (
         'bill_of_lading', 'commercial_invoice', 'packing_list',
         'customs_declaration', 'other', 'unknown',
         'consignment_note', 'delivery_order', 'air_waybill'
       ) then
      raise exception using errcode = '22023', message = 'The document type is not supported.';
    end if;
  elsif p_field_key = 'weight_unit' or p_field_key = 'net_weight_unit' then
    v_string_value := p_proposed_value #>> '{}';
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'string'
       or v_string_value not in ('kg', 'lb', 'mt', 'ton') then
      raise exception using errcode = '22023', message = 'The weight unit is not supported.';
    end if;
  elsif p_field_key = 'freight_payment_terms' then
    v_string_value := p_proposed_value #>> '{}';
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'string'
       or v_string_value not in ('prepaid', 'collect', 'third_party') then
      raise exception using errcode = '22023', message = 'The freight payment term is not supported.';
    end if;
  elsif p_field_key = 'incoterms' then
    v_string_value := pg_catalog.upper(pg_catalog.btrim(p_proposed_value #>> '{}'));
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'string'
       or v_string_value not in ('EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP') then
      raise exception using errcode = '22023', message = 'The Incoterm code is not one of the eleven Incoterms 2020 rules.';
    end if;
    p_proposed_value := pg_catalog.to_jsonb(v_string_value);
  elsif p_field_key = 'declared_currency' then
    v_string_value := pg_catalog.upper(pg_catalog.btrim(p_proposed_value #>> '{}'));
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'string'
       or v_string_value !~ '^[A-Z]{3}$' then
      raise exception using errcode = '22023', message = 'Currency corrections must use a three-letter code.';
    end if;
    p_proposed_value := pg_catalog.to_jsonb(v_string_value);
  elsif p_field_key = 'scac' then
    v_string_value := pg_catalog.upper(pg_catalog.btrim(p_proposed_value #>> '{}'));
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'string'
       or v_string_value !~ '^[A-Z0-9]{4}$' then
      raise exception using errcode = '22023', message = 'SCAC corrections must contain four letters or digits.';
    end if;
    p_proposed_value := pg_catalog.to_jsonb(v_string_value);
  else
    if pg_catalog.jsonb_typeof(p_proposed_value) <> 'string'
       or pg_catalog.length(p_proposed_value #>> '{}') not between 1 and 2000 then
      raise exception using errcode = '22023', message = 'Text corrections must contain between 1 and 2000 characters.';
    end if;
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.id = p_document_id
   for update;

  if not found or v_document.shipment_id is null then
    raise exception using errcode = 'P0002', message = 'A document linked to a shipment was not found.';
  end if;

  if not private.is_org_member(
    v_document.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot propose field corrections.';
  end if;

  v_original_present := coalesce(v_document.extracted_data, '{}'::jsonb) ? p_field_key;
  v_original_value := v_document.extracted_data -> p_field_key;
  v_source_evidence := coalesce(
    v_document.field_evidence -> p_field_key,
    '{}'::jsonb
  );

  if v_original_present and v_original_value is not distinct from p_proposed_value then
    raise exception using errcode = '22023', message = 'The proposed value is identical to the current extracted value.';
  end if;

  insert into public.shipment_field_corrections (
    organization_id, shipment_id, document_id, field_key,
    original_value, original_value_present, proposed_value,
    source_evidence, note, status, created_by
  ) values (
    v_document.organization_id, v_document.shipment_id, v_document.id, p_field_key,
    v_original_value, v_original_present, p_proposed_value,
    v_source_evidence, v_normalized_note, 'pending', v_actor
  )
  returning id into v_correction_id;

  insert into public.shipment_review_events (
    organization_id, shipment_id, document_id, actor_id,
    event_type, entity_type, entity_id, before_snapshot, after_snapshot, note
  ) values (
    v_document.organization_id, v_document.shipment_id, v_document.id, v_actor,
    'field_correction.proposed', 'field_correction', v_correction_id,
    pg_catalog.jsonb_build_object('field_key', p_field_key, 'value', v_original_value, 'present', v_original_present),
    pg_catalog.jsonb_build_object('field_key', p_field_key, 'value', p_proposed_value, 'source_evidence', v_source_evidence),
    v_normalized_note
  );

  return pg_catalog.jsonb_build_object(
    'correction_id', v_correction_id,
    'status', 'pending',
    'shipment_id', v_document.shipment_id,
    'document_id', v_document.id,
    'field_key', p_field_key
  );
end;
$function$;

create or replace function public.decide_shipment_field_correction(
  p_correction_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_correction public.shipment_field_corrections%rowtype;
  v_document public.documents%rowtype;
  v_actor uuid := (select auth.uid());
  v_decision_note text := pg_catalog.nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_event_type text;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_correction_id is null or p_decision not in ('accept', 'reject') then
    raise exception using errcode = '22023', message = 'Choose a valid field-correction decision.';
  end if;

  select c.*
    into v_correction
    from public.shipment_field_corrections as c
   where c.id = p_correction_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Field correction not found.';
  end if;

  if not private.is_org_member(
    v_correction.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot decide field corrections.';
  end if;

  if v_correction.status <> 'pending' then
    raise exception using errcode = '55000', message = 'This field correction has already been decided.';
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.organization_id = v_correction.organization_id
     and d.id = v_correction.document_id
     and d.shipment_id = v_correction.shipment_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'The source document is no longer linked to this shipment.';
  end if;

  if p_decision = 'accept' then
    if (coalesce(v_document.extracted_data, '{}'::jsonb) ? v_correction.field_key)
        is distinct from v_correction.original_value_present
       or (v_document.extracted_data -> v_correction.field_key)
        is distinct from v_correction.original_value then
      raise exception using errcode = '40001', message = 'The extracted field changed after this correction was proposed. Re-open the evidence and submit a new correction.';
    end if;

    update public.documents
       set extracted_data = pg_catalog.jsonb_set(
             coalesce(extracted_data, '{}'::jsonb),
             array[v_correction.field_key],
             v_correction.proposed_value,
             true
           ),
           document_type = case
             when v_correction.field_key = 'document_type'
               then (v_correction.proposed_value #>> '{}')::public.document_type
             else document_type
           end,
           missing_fields = case
             when v_correction.field_key = any(missing_fields)
               then pg_catalog.array_remove(missing_fields, v_correction.field_key)
             else missing_fields
           end
     where id = v_document.id
       and organization_id = v_document.organization_id;

    update public.shipment_field_corrections
       set status = 'accepted',
           reviewed_by = v_actor,
           reviewed_at = pg_catalog.now()
     where id = v_correction.id;

    v_event_type := 'field_correction.accepted';

    insert into public.shipment_review_events (
      organization_id, shipment_id, document_id, actor_id,
      event_type, entity_type, entity_id, before_snapshot, after_snapshot, note
    ) values (
      v_correction.organization_id, v_correction.shipment_id, v_correction.document_id, v_actor,
      v_event_type, 'field_correction', v_correction.id,
      pg_catalog.jsonb_build_object('field_key', v_correction.field_key, 'value', v_correction.original_value, 'present', v_correction.original_value_present),
      pg_catalog.jsonb_build_object('field_key', v_correction.field_key, 'value', v_correction.proposed_value, 'status', 'accepted'),
      coalesce(v_decision_note, v_correction.note)
    );
  else
    update public.shipment_field_corrections
       set status = 'rejected',
           reviewed_by = v_actor,
           reviewed_at = pg_catalog.now()
     where id = v_correction.id;

    v_event_type := 'field_correction.rejected';

    insert into public.shipment_review_events (
      organization_id, shipment_id, document_id, actor_id,
      event_type, entity_type, entity_id, before_snapshot, after_snapshot, note
    ) values (
      v_correction.organization_id, v_correction.shipment_id, v_correction.document_id, v_actor,
      v_event_type, 'field_correction', v_correction.id,
      pg_catalog.jsonb_build_object('field_key', v_correction.field_key, 'value', v_correction.proposed_value, 'status', 'pending'),
      pg_catalog.jsonb_build_object('field_key', v_correction.field_key, 'status', 'rejected'),
      coalesce(v_decision_note, 'The proposed correction was rejected after evidence review.')
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'correction_id', v_correction.id,
    'decision', p_decision,
    'shipment_id', v_correction.shipment_id,
    'document_id', v_correction.document_id,
    'field_key', v_correction.field_key
  );
end;
$function$;

create or replace function public.resolve_shipment_discrepancy(
  p_discrepancy_id uuid,
  p_resolution text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_finding public.shipment_discrepancies%rowtype;
  v_actor uuid := (select auth.uid());
  v_note text := pg_catalog.btrim(coalesce(p_note, ''));
  v_event_type text;
  v_status text;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_discrepancy_id is null
     or p_resolution not in ('resolved', 'accepted', 'false_positive')
     or pg_catalog.length(v_note) not between 3 and 2000 then
    raise exception using errcode = '22023', message = 'Choose a valid finding resolution and provide a reason between 3 and 2000 characters.';
  end if;

  select f.*
    into v_finding
    from public.shipment_discrepancies as f
   where f.id = p_discrepancy_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Reconciliation finding not found.';
  end if;

  if not private.is_org_member(
    v_finding.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot resolve reconciliation findings.';
  end if;

  if v_finding.status <> 'open' then
    raise exception using errcode = '55000', message = 'This finding has already been resolved.';
  end if;

  update public.shipment_discrepancies
     set status = p_resolution,
         resolved_by = v_actor,
         resolved_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   where id = v_finding.id
     and organization_id = v_finding.organization_id;

  v_event_type := case p_resolution
    when 'resolved' then 'finding.resolved'
    when 'accepted' then 'finding.accepted'
    else 'finding.false_positive'
  end;

  insert into public.shipment_review_events (
    organization_id, shipment_id, actor_id,
    event_type, entity_type, entity_id, before_snapshot, after_snapshot, note
  ) values (
    v_finding.organization_id, v_finding.shipment_id, v_actor,
    v_event_type, 'discrepancy', v_finding.id,
    pg_catalog.jsonb_build_object('status', v_finding.status, 'severity', v_finding.severity, 'rule_code', v_finding.rule_code, 'observed_values', v_finding.observed_values),
    pg_catalog.jsonb_build_object('status', p_resolution, 'resolved_by', v_actor),
    v_note
  );

  return pg_catalog.jsonb_build_object(
    'discrepancy_id', v_finding.id,
    'resolution', p_resolution,
    'shipment_id', v_finding.shipment_id
  );
end;
$function$;

revoke all on function public.propose_shipment_field_correction(uuid, text, jsonb, text) from public, anon;
revoke all on function public.decide_shipment_field_correction(uuid, text, text) from public, anon;
revoke all on function public.resolve_shipment_discrepancy(uuid, text, text) from public, anon;

grant execute on function public.propose_shipment_field_correction(uuid, text, jsonb, text) to authenticated;
grant execute on function public.decide_shipment_field_correction(uuid, text, text) to authenticated;
grant execute on function public.resolve_shipment_discrepancy(uuid, text, text) to authenticated;

comment on table public.shipment_review_events is
  'Append-only, source-linked review ledger for human field corrections and reconciliation-finding decisions.';

comment on table public.shipment_field_corrections is
  'Immutable proposed field corrections. Only the one-time pending-to-accepted/rejected decision is mutable through restricted RPC functions.';

commit;