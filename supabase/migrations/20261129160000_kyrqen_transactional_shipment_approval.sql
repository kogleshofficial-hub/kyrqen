begin;

-- Keep the original document-approval transaction private. The public API below
-- enforces the ISO 6346 blocker/override rule before invoking it.
alter function public.review_kyrqen_document(uuid, text) set schema private;
alter function private.review_kyrqen_document(uuid, text) rename to review_kyrqen_document_impl;
revoke all on function private.review_kyrqen_document_impl(uuid, text) from public, anon, authenticated;

create or replace function private.iso6346_check_digit(p_container_number text)
returns integer
language plpgsql
immutable
strict
set search_path = ''
as $function$
declare
  v_normalized text := pg_catalog.upper(
    pg_catalog.regexp_replace(pg_catalog.btrim(p_container_number), '[[:space:]-]', '', 'g')
  );
  v_letter_values integer[] := array[
    10,12,13,14,15,16,17,18,19,20,21,23,24,
    25,26,27,28,29,30,31,32,34,35,36,37,38
  ];
  v_character text;
  v_value integer;
  v_sum bigint := 0;
  v_index integer;
  v_remainder integer;
begin
  if v_normalized !~ '^[A-Z]{3}[UJZ][0-9]{6}$' then
    return null;
  end if;

  for v_index in 1..10 loop
    v_character := pg_catalog.substr(v_normalized, v_index, 1);
    if v_character ~ '^[0-9]$' then
      v_value := v_character::integer;
    else
      v_value := v_letter_values[pg_catalog.ascii(v_character) - 64];
    end if;
    v_sum := v_sum + (v_value::bigint * (2::bigint ^ (v_index - 1)));
  end loop;

  v_remainder := pg_catalog.mod(v_sum, 11)::integer;
  return case when v_remainder = 10 then 0 else v_remainder end;
end;
$function$;

create table public.shipment_containers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  source_document_id uuid not null,
  container_number text not null,
  owner_code text not null,
  equipment_category text not null,
  serial_number text not null,
  check_digit text not null,
  expected_check_digit integer not null,
  check_digit_valid boolean not null,
  seal_number text,
  container_type text,
  override_reason text,
  override_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint shipment_containers_iso_format_chk
    check (container_number ~ '^[A-Z]{3}[UJZ][0-9]{7}$'),
  constraint shipment_containers_digit_chk
    check (check_digit ~ '^[0-9]$' and expected_check_digit between 0 and 9),
  constraint shipment_containers_override_chk
    check (
      (check_digit_valid and override_reason is null and override_by is null)
      or
      (not check_digit_valid and pg_catalog.length(pg_catalog.btrim(override_reason)) >= 10 and override_by is not null)
    ),
  constraint shipment_containers_org_shipment_container_key
    unique (organization_id, shipment_id, container_number),
  constraint shipment_containers_org_shipment_fk
    foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id)
    on delete cascade,
  constraint shipment_containers_org_document_fk
    foreign key (organization_id, source_document_id)
    references public.documents(organization_id, id)
    on delete restrict
);

create index shipment_containers_org_container_idx
  on public.shipment_containers (organization_id, container_number);
create index shipment_containers_org_document_idx
  on public.shipment_containers (organization_id, source_document_id);
create index shipment_containers_org_shipment_idx
  on public.shipment_containers (organization_id, shipment_id);

alter table public.shipment_containers enable row level security;

create policy shipment_containers_select
  on public.shipment_containers
  for select
  to authenticated
  using (private.is_org_member(organization_id));

revoke all on public.shipment_containers from anon, authenticated;
grant select on public.shipment_containers to authenticated;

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

create or replace function private.reject_kyrqen_document_impl(p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_organization_id uuid;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select d.organization_id
    into v_organization_id
    from public.documents as d
   where d.id = p_document_id;

  if v_organization_id is null then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  if not private.is_org_member(
    v_organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot reject documents.';
  end if;

  return private.review_kyrqen_document_impl(p_document_id, 'reject');
end;
$function$;

create or replace function public.approve_shipment_draft(
  p_document_id uuid,
  p_override_reason text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.approve_shipment_draft_impl(p_document_id, p_override_reason);
$function$;

create or replace function public.reject_kyrqen_document(p_document_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.reject_kyrqen_document_impl(p_document_id);
$function$;

revoke all on function private.approve_shipment_draft_impl(uuid, text) from public, anon;
revoke all on function private.reject_kyrqen_document_impl(uuid) from public, anon;
grant execute on function private.approve_shipment_draft_impl(uuid, text) to authenticated;
grant execute on function private.reject_kyrqen_document_impl(uuid) to authenticated;

revoke all on function public.approve_shipment_draft(uuid, text) from public, anon;
revoke all on function public.reject_kyrqen_document(uuid) from public, anon;
grant execute on function public.approve_shipment_draft(uuid, text) to authenticated;
grant execute on function public.reject_kyrqen_document(uuid) to authenticated;

commit;
