begin;

create or replace function private.is_org_member(
  p_organization_id uuid,
  p_allowed_roles public.organization_role[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.organization_members as member
    where member.organization_id = p_organization_id
      and member.user_id = (select auth.uid())
      and (
        p_allowed_roles is null
        or member.role = any(p_allowed_roles)
        or (
          member.role = 'org_admin'::public.organization_role
          and 'admin'::public.organization_role = any(p_allowed_roles)
        )
        or (
          member.role = 'senior_operator'::public.organization_role
          and 'ops'::public.organization_role = any(p_allowed_roles)
        )
      )
  );
$function$;

drop policy if exists documents_insert on public.documents;
create policy documents_insert
on public.documents
for insert
to authenticated
with check (
  uploaded_by = (select auth.uid())
  and private.is_org_member(
    organization_id,
    array[
      'owner'::public.organization_role,
      'admin'::public.organization_role,
      'ops'::public.organization_role,
      'junior_clerk'::public.organization_role
    ]
  )
);

drop policy if exists kyrqen_documents_insert on storage.objects;
create policy kyrqen_documents_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'shipment-documents'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.is_org_member(
        ((storage.foldername(name))[1])::uuid,
        array[
          'owner'::public.organization_role,
          'admin'::public.organization_role,
          'ops'::public.organization_role,
          'junior_clerk'::public.organization_role
        ]
      )
    else false
  end
);

drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select
on public.audit_logs
for select
to authenticated
using (
  private.is_org_member(
    organization_id,
    array[
      'owner'::public.organization_role,
      'admin'::public.organization_role,
      'auditor'::public.organization_role
    ]
  )
);

do $patch_propose$
declare
  v_definition text;
  v_old text := 'array[''owner'', ''admin'', ''ops'']::public.organization_role[]';
  v_new text := 'array[''owner'', ''admin'', ''ops'', ''junior_clerk'']::public.organization_role[]';
begin
  v_definition := pg_catalog.pg_get_functiondef(
    'private.propose_shipment_field_correction(uuid,text,jsonb,text)'::regprocedure
  );

  if pg_catalog.strpos(v_definition, v_old) = 0 then
    raise exception 'Expected proposal-role check was not found; refusing to modify correction authorization.';
  end if;

  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$patch_propose$;

do $patch_approval$
declare
  v_definition text;
  v_old text := 'if v_role not in (''owner'', ''admin'') then';
  v_new text := 'if v_role not in (''owner'', ''admin'', ''org_admin'') then';
begin
  v_definition := pg_catalog.pg_get_functiondef(
    'private.approve_shipment_draft_impl(uuid,text)'::regprocedure
  );

  if pg_catalog.strpos(v_definition, v_old) = 0 then
    raise exception 'Expected container check-digit override guard was not found; refusing to modify approval authorization.';
  end if;

  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$patch_approval$;

comment on function private.is_org_member(uuid, public.organization_role[])
  is 'Tenant membership check with backward-compatible org_admin/admin and senior_operator/ops aliases; junior_clerk and auditor receive no privileged alias.';

commit;
