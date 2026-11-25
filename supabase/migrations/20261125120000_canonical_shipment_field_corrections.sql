begin;

alter table public.shipment_field_corrections
  add column if not exists shipment_original_value jsonb,
  add column if not exists shipment_original_value_present boolean not null default false;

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
     or new.shipment_original_value is distinct from old.shipment_original_value
     or new.shipment_original_value_present is distinct from old.shipment_original_value_present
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
  v_shipment public.shipments%rowtype;
  v_actor uuid := (select auth.uid());
  v_correction_id uuid;
  v_source_evidence jsonb;
  v_original_value jsonb;
  v_original_present boolean;
  v_shipment_field_key text;
  v_shipment_original_value jsonb;
  v_shipment_original_present boolean := false;
  v_normalized_note text := pg_catalog.btrim(coalesce(p_note, ''));
  v_string_value text;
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
  elsif p_field_key in ('weight_unit', 'net_weight_unit') then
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

  select s.*
    into v_shipment
    from public.shipments as s
   where s.organization_id = v_document.organization_id
     and s.id = v_document.shipment_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'The linked shipment record was not found.';
  end if;

  v_original_present := coalesce(v_document.extracted_data, '{}'::jsonb) ? p_field_key;
  v_original_value := v_document.extracted_data -> p_field_key;
  v_source_evidence := coalesce(v_document.field_evidence -> p_field_key, '{}'::jsonb);

  v_shipment_field_key := case p_field_key
    when 'shipment_reference' then 'reference'
    when 'document_type' then null
    when 'trade_terms' then null
    else p_field_key
  end;

  if v_shipment_field_key is not null then
    v_shipment_original_present := pg_catalog.to_jsonb(v_shipment) ? v_shipment_field_key;
    v_shipment_original_value := pg_catalog.to_jsonb(v_shipment) -> v_shipment_field_key;
  end if;

  if v_original_present
     and v_original_value is not distinct from p_proposed_value
     and (
       v_shipment_field_key is null
       or (
         v_shipment_original_present
         and v_shipment_original_value is not distinct from p_proposed_value
       )
     ) then
    raise exception using errcode = '22023', message = 'The proposed value already matches both the extracted value and linked shipment field.';
  end if;

  insert into public.shipment_field_corrections (
    organization_id, shipment_id, document_id, field_key,
    original_value, original_value_present,
    shipment_original_value, shipment_original_value_present,
    proposed_value, source_evidence, note, status, created_by
  ) values (
    v_document.organization_id, v_document.shipment_id, v_document.id, p_field_key,
    v_original_value, v_original_present,
    v_shipment_original_value, v_shipment_original_present,
    p_proposed_value, v_source_evidence, v_normalized_note, 'pending', v_actor
  )
  returning id into v_correction_id;

  insert into public.shipment_review_events (
    organization_id, shipment_id, document_id, actor_id,
    event_type, entity_type, entity_id, before_snapshot, after_snapshot, note
  ) values (
    v_document.organization_id, v_document.shipment_id, v_document.id, v_actor,
    'field_correction.proposed', 'field_correction', v_correction_id,
    pg_catalog.jsonb_build_object(
      'field_key', p_field_key,
      'document_value', v_original_value,
      'document_value_present', v_original_present,
      'shipment_field_key', v_shipment_field_key,
      'shipment_value', v_shipment_original_value,
      'shipment_value_present', v_shipment_original_present
    ),
    pg_catalog.jsonb_build_object(
      'field_key', p_field_key,
      'proposed_value', p_proposed_value,
      'source_evidence', v_source_evidence
    ),
    v_normalized_note
  );

  return pg_catalog.jsonb_build_object(
    'correction_id', v_correction_id,
    'status', 'pending',
    'shipment_id', v_document.shipment_id,
    'document_id', v_document.id,
    'field_key', p_field_key,
    'shipment_field_key', v_shipment_field_key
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
  v_shipment public.shipments%rowtype;
  v_actor uuid := (select auth.uid());
  v_decision_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_event_type text;
  v_shipment_field_key text;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_correction_id is null or p_decision is null or p_decision not in ('accept', 'reject') then
    raise exception using errcode = '22023', message = 'Choose a valid field-correction decision.';
  end if;

  if v_decision_note is null or pg_catalog.length(v_decision_note) not between 3 and 2000 then
    raise exception using errcode = '22023', message = 'A correction decision reason between 3 and 2000 characters is required.';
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

  v_shipment_field_key := case v_correction.field_key
    when 'shipment_reference' then 'reference'
    when 'document_type' then null
    when 'trade_terms' then null
    else v_correction.field_key
  end;

  if v_shipment_field_key is not null then
    select s.*
      into v_shipment
      from public.shipments as s
     where s.organization_id = v_correction.organization_id
       and s.id = v_correction.shipment_id
     for update;

    if not found then
      raise exception using errcode = 'P0002', message = 'The linked shipment record could not be loaded.';
    end if;
  end if;

  if p_decision = 'accept' then
    if (coalesce(v_document.extracted_data, '{}'::jsonb) ? v_correction.field_key)
        is distinct from v_correction.original_value_present
       or (v_document.extracted_data -> v_correction.field_key)
        is distinct from v_correction.original_value then
      raise exception using errcode = '40001', message = 'The extracted field changed after this correction was proposed. Re-open the evidence and submit a new correction.';
    end if;

    if v_shipment_field_key is not null and (
      (pg_catalog.to_jsonb(v_shipment) ? v_shipment_field_key)
        is distinct from v_correction.shipment_original_value_present
      or (pg_catalog.to_jsonb(v_shipment) -> v_shipment_field_key)
        is distinct from v_correction.shipment_original_value
    ) then
      raise exception using errcode = '40001', message = 'The linked shipment field changed after this correction was proposed. Re-open the evidence and submit a new correction.';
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

    if v_shipment_field_key is not null then
      update public.shipments
         set reference = case when v_shipment_field_key = 'reference' then v_correction.proposed_value #>> '{}' else reference end,
             bill_of_lading_number = case when v_shipment_field_key = 'bill_of_lading_number' then v_correction.proposed_value #>> '{}' else bill_of_lading_number end,
             house_bill_of_lading_number = case when v_shipment_field_key = 'house_bill_of_lading_number' then v_correction.proposed_value #>> '{}' else house_bill_of_lading_number end,
             booking_reference = case when v_shipment_field_key = 'booking_reference' then v_correction.proposed_value #>> '{}' else booking_reference end,
             tracking_number = case when v_shipment_field_key = 'tracking_number' then v_correction.proposed_value #>> '{}' else tracking_number end,
             carrier = case when v_shipment_field_key = 'carrier' then v_correction.proposed_value #>> '{}' else carrier end,
             vessel_or_flight_number = case when v_shipment_field_key = 'vessel_or_flight_number' then v_correction.proposed_value #>> '{}' else vessel_or_flight_number end,
             shipper = case when v_shipment_field_key = 'shipper' then v_correction.proposed_value #>> '{}' else shipper end,
             consignee = case when v_shipment_field_key = 'consignee' then v_correction.proposed_value #>> '{}' else consignee end,
             origin_port = case when v_shipment_field_key = 'origin_port' then v_correction.proposed_value #>> '{}' else origin_port end,
             destination_port = case when v_shipment_field_key = 'destination_port' then v_correction.proposed_value #>> '{}' else destination_port end,
             container_numbers = case when v_shipment_field_key = 'container_numbers'
               then array(select pg_catalog.jsonb_array_elements_text(v_correction.proposed_value))
               else container_numbers end,
             gross_weight = case when v_shipment_field_key = 'gross_weight' then (v_correction.proposed_value #>> '{}')::numeric else gross_weight end,
             weight_unit = case when v_shipment_field_key = 'weight_unit' then v_correction.proposed_value #>> '{}' else weight_unit end,
             incoterms = case when v_shipment_field_key = 'incoterms' then v_correction.proposed_value #>> '{}' else incoterms end,
             cargo_description = case when v_shipment_field_key = 'cargo_description' then v_correction.proposed_value #>> '{}' else cargo_description end,
             scac = case when v_shipment_field_key = 'scac' then v_correction.proposed_value #>> '{}' else scac end,
             notify_party = case when v_shipment_field_key = 'notify_party' then v_correction.proposed_value #>> '{}' else notify_party end,
             origin_unlocode = case when v_shipment_field_key = 'origin_unlocode' then v_correction.proposed_value #>> '{}' else origin_unlocode end,
             destination_unlocode = case when v_shipment_field_key = 'destination_unlocode' then v_correction.proposed_value #>> '{}' else destination_unlocode end,
             net_weight = case when v_shipment_field_key = 'net_weight' then (v_correction.proposed_value #>> '{}')::numeric else net_weight end,
             net_weight_unit = case when v_shipment_field_key = 'net_weight_unit' then v_correction.proposed_value #>> '{}' else net_weight_unit end,
             package_count = case when v_shipment_field_key = 'package_count' then (v_correction.proposed_value #>> '{}')::numeric::integer else package_count end,
             package_unit = case when v_shipment_field_key = 'package_unit' then v_correction.proposed_value #>> '{}' else package_unit end,
             measurement_cbm = case when v_shipment_field_key = 'measurement_cbm' then (v_correction.proposed_value #>> '{}')::numeric else measurement_cbm end,
             freight_payment_terms = case when v_shipment_field_key = 'freight_payment_terms' then v_correction.proposed_value #>> '{}' else freight_payment_terms end,
             declared_value = case when v_shipment_field_key = 'declared_value' then (v_correction.proposed_value #>> '{}')::numeric else declared_value end,
             declared_currency = case when v_shipment_field_key = 'declared_currency' then v_correction.proposed_value #>> '{}' else declared_currency end,
             hs_codes = case when v_shipment_field_key = 'hs_codes'
               then array(select pg_catalog.jsonb_array_elements_text(v_correction.proposed_value))
               else hs_codes end,
             updated_by = v_actor
       where organization_id = v_correction.organization_id
         and id = v_correction.shipment_id;
    end if;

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
      pg_catalog.jsonb_build_object(
        'field_key', v_correction.field_key,
        'document_value', v_correction.original_value,
        'shipment_field_key', v_shipment_field_key,
        'shipment_value', v_correction.shipment_original_value,
        'shipment_value_present', v_correction.shipment_original_value_present
      ),
      pg_catalog.jsonb_build_object(
        'field_key', v_correction.field_key,
        'value', v_correction.proposed_value,
        'status', 'accepted',
        'shipment_field_key', v_shipment_field_key
      ),
      v_decision_note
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
      v_decision_note
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'correction_id', v_correction.id,
    'decision', p_decision,
    'shipment_id', v_correction.shipment_id,
    'document_id', v_correction.document_id,
    'field_key', v_correction.field_key,
    'shipment_field_key', v_shipment_field_key
  );
end;
$function$;

commit;