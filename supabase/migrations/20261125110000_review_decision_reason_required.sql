begin;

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
  v_decision_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_event_type text;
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
     or p_resolution is null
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

commit;