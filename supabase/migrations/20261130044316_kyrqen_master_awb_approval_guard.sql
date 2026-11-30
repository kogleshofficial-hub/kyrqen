begin;

create or replace function private.approve_shipment_draft_impl(
  p_document_id uuid,
  p_override_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
  v_document public.documents%rowtype;
  v_raw_container text;
  v_container text;
  v_expected integer;
  v_supplied integer;
  v_invalid_count integer := 0;
  v_master_awb_raw text;
  v_master_awb text;
  v_awb_expected integer;
  v_awb_supplied integer;
  v_result jsonb;
  v_shipment_id uuid;
  v_container_id uuid;
  v_override_reason text := nullif(pg_catalog.btrim(coalesce(p_override_reason, '')), '');
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null then
    raise exception using errcode = '22023', message = 'A document identifier is required.';
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.id = p_document_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not private.is_org_member(
    v_document.organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot approve shipment drafts.';
  end if;

  select m.role::text
    into v_role
    from public.organization_members as m
   where m.organization_id = v_document.organization_id
     and m.user_id = v_actor;

  -- Idempotent retries for previously approved documents do not create new records.
  if v_document.extraction_review_status = 'approved' and v_document.shipment_id is not null then
    return private.review_kyrqen_document_impl(p_document_id, 'approve');
  end if;

  -- A legacy generic AWB value is treated as a Master AWB only when it has
  -- the unmistakable numeric carrier-prefix + eight-digit serial/check form.
  -- Alphanumeric House AWB references are not checked by the IATA algorithm.
  v_master_awb_raw := nullif(
    pg_catalog.btrim(
      v_document.extracted_data #>> '{document_specific_fields,master_air_waybill_number}'
    ),
    ''
  );

  if v_master_awb_raw is null then
    v_master_awb_raw := case
      when coalesce(
        v_document.extracted_data #>> '{document_specific_fields,air_waybill_number}',
        ''
      ) ~ '^[0-9]{3}[[:space:]-]?[0-9]{4}[[:space:]-]?[0-9]{4}$'
      then v_document.extracted_data #>> '{document_specific_fields,air_waybill_number}'
      else null
    end;
  end if;

  if v_master_awb_raw is not null then
    v_master_awb := pg_catalog.regexp_replace(
      pg_catalog.btrim(v_master_awb_raw),
      '[[:space:]-]',
      '',
      'g'
    );

    if v_master_awb !~ '^[0-9]{11}$' then
      raise exception using
        errcode = '55000',
        message = 'Master AWB format is invalid. Verify the 11-digit airline prefix, serial number and check digit against the original air waybill.';
    end if;

    v_awb_expected := pg_catalog.mod(
      pg_catalog.substr(v_master_awb, 4, 7)::bigint,
      7
    )::integer;
    v_awb_supplied := pg_catalog.substr(v_master_awb, 11, 1)::integer;

    if v_awb_expected is distinct from v_awb_supplied then
      raise exception using
        errcode = '55000',
        message = pg_catalog.format(
          'Master AWB check digit is invalid. The serial number requires check digit %s. Verify the original air waybill before changing the draft.',
          v_awb_expected
        );
    end if;
  end if;

  if pg_catalog.jsonb_typeof(coalesce(v_document.extracted_data, '{}'::jsonb) -> 'container_numbers') = 'array' then
    for v_raw_container in
      select distinct item.value
        from pg_catalog.jsonb_array_elements_text(v_document.extracted_data -> 'container_numbers') as item(value)
    loop
      v_container := pg_catalog.upper(
        pg_catalog.regexp_replace(pg_catalog.btrim(v_raw_container), '[[:space:]-]', '', 'g')
      );

      if v_container !~ '^[A-Z]{3}[UJZ][0-9]{7}$' then
        raise exception using
          errcode = '55000',
          message = pg_catalog.format(
            'Container identifier %s has an invalid ISO 6346 format. Correct the source value before approval.',
            pg_catalog.left(v_container, 32)
          );
      end if;

      v_expected := private.iso6346_check_digit(pg_catalog.left(v_container, 10));
      v_supplied := pg_catalog.right(v_container, 1)::integer;

      if v_expected is distinct from v_supplied then
        v_invalid_count := v_invalid_count + 1;
      end if;
    end loop;
  end if;

  if v_invalid_count > 0 then
    if v_role not in ('owner', 'admin') then
      raise exception using
        errcode = '42501',
        message = 'An invalid ISO 6346 check digit can only be overridden by an organization owner or admin.';
    end if;

    if v_override_reason is null or pg_catalog.length(v_override_reason) not between 10 and 2000 then
      raise exception using
        errcode = '55000',
        message = 'Critical blocker: provide an owner/admin override reason of 10–2000 characters after checking the original container marking.';
    end if;
  end if;

  -- The legacy approval transaction still performs document completeness,
  -- duplicate shipment matching, status changes and document approval atomically.
  v_result := private.review_kyrqen_document_impl(p_document_id, 'approve');
  v_shipment_id := nullif(v_result ->> 'shipment_id', '')::uuid;

  if v_shipment_id is null then
    raise exception using errcode = 'P0001', message = 'The approval transaction did not return a shipment identifier.';
  end if;

  if pg_catalog.jsonb_typeof(coalesce(v_document.extracted_data, '{}'::jsonb) -> 'container_numbers') = 'array' then
    for v_raw_container in
      select distinct item.value
        from pg_catalog.jsonb_array_elements_text(v_document.extracted_data -> 'container_numbers') as item(value)
    loop
      v_container := pg_catalog.upper(
        pg_catalog.regexp_replace(pg_catalog.btrim(v_raw_container), '[[:space:]-]', '', 'g')
      );
      v_expected := private.iso6346_check_digit(pg_catalog.left(v_container, 10));
      v_supplied := pg_catalog.right(v_container, 1)::integer;

      insert into public.shipment_containers (
        organization_id, shipment_id, source_document_id, container_number,
        owner_code, equipment_category, serial_number, check_digit,
        expected_check_digit, check_digit_valid, override_reason, override_by
      ) values (
        v_document.organization_id, v_shipment_id, v_document.id, v_container,
        pg_catalog.left(v_container, 3), pg_catalog.substr(v_container, 4, 1),
        pg_catalog.substr(v_container, 5, 6), pg_catalog.right(v_container, 1),
        v_expected, (v_expected = v_supplied),
        case when v_expected = v_supplied then null else v_override_reason end,
        case when v_expected = v_supplied then null else v_actor end
      )
      on conflict (organization_id, shipment_id, container_number) do nothing
      returning id into v_container_id;

      if v_container_id is not null and v_expected <> v_supplied then
        insert into public.shipment_review_events (
          organization_id, shipment_id, document_id, actor_id,
          event_type, entity_type, entity_id, before_snapshot, after_snapshot, note
        ) values (
          v_document.organization_id, v_shipment_id, v_document.id, v_actor,
          'container.check_digit_override', 'shipment_container', v_container_id,
          pg_catalog.jsonb_build_object(
            'container_number', v_container,
            'expected_check_digit', v_expected,
            'supplied_check_digit', v_supplied,
            'check_digit_valid', false
          ),
          pg_catalog.jsonb_build_object(
            'override_reason', v_override_reason,
            'override_by', v_actor,
            'approval_document_id', v_document.id
          ),
          v_override_reason
        );
      end if;

      v_container_id := null;
    end loop;
  end if;

  return v_result || pg_catalog.jsonb_build_object(
    'container_records_created', true,
    'container_count', coalesce(pg_catalog.jsonb_array_length(v_document.extracted_data -> 'container_numbers'), 0),
    'invalid_container_overrides', v_invalid_count
  );
end;
$function$;

revoke all on function private.approve_shipment_draft_impl(uuid, text) from public, anon;
grant execute on function private.approve_shipment_draft_impl(uuid, text) to authenticated;

commit;
