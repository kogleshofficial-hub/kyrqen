begin;

create or replace function private.change_kyrqen_member_role_impl(
  p_organization_id uuid,
  p_user_id uuid,
  p_role public.organization_role
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_before public.organization_members%rowtype;
  v_admin_count integer;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if p_organization_id is null or p_user_id is null or p_role is null then
    raise exception using errcode = '22023', message = 'Organization, member and role are required.';
  end if;
  if p_role::text not in (
    'admin','org_admin','ops','senior_operator','junior_clerk',
    'auditor','finance','viewer'
  ) then
    raise exception using errcode = '22023', message = 'This workspace role cannot be assigned.';
  end if;
  if not private.is_org_member(
    p_organization_id,
    array['owner','admin']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Only a workspace owner or administrator can change member roles.';
  end if;

  select m.*
    into v_before
    from public.organization_members m
   where m.organization_id = p_organization_id
     and m.user_id = p_user_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Workspace member not found.';
  end if;
  if v_before.role = 'owner' then
    raise exception using errcode = '42501', message = 'The workspace owner role cannot be changed.';
  end if;

  if v_before.role in ('admin','org_admin')
     and p_role not in ('admin','org_admin') then
    select count(*) into v_admin_count
      from public.organization_members m
     where m.organization_id = p_organization_id
       and m.role in ('owner','admin','org_admin');
    if v_admin_count <= 1 then
      raise exception using errcode = '55000', message = 'The last workspace administrator cannot be demoted.';
    end if;
  end if;

  update public.organization_members
     set role = p_role
   where organization_id = p_organization_id
     and user_id = p_user_id;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    p_organization_id, v_actor, 'organization.member_role_changed',
    'organization_member', p_user_id,
    pg_catalog.jsonb_build_object(
      'before_role', v_before.role::text,
      'after_role', p_role::text,
      'member_user_id', p_user_id
    )
  );

  return pg_catalog.jsonb_build_object(
    'organization_id', p_organization_id,
    'user_id', p_user_id,
    'before_role', v_before.role::text,
    'role', p_role::text
  );
end;
$function$;

create or replace function private.remove_kyrqen_member_impl(
  p_organization_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_before public.organization_members%rowtype;
  v_admin_count integer;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if p_organization_id is null or p_user_id is null then
    raise exception using errcode = '22023', message = 'Organization and member are required.';
  end if;
  if not private.is_org_member(
    p_organization_id,
    array['owner','admin']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Only a workspace owner or administrator can remove members.';
  end if;

  select m.*
    into v_before
    from public.organization_members m
   where m.organization_id = p_organization_id
     and m.user_id = p_user_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Workspace member not found.';
  end if;
  if v_before.role = 'owner' then
    raise exception using errcode = '42501', message = 'The workspace owner cannot be removed.';
  end if;

  if v_before.role in ('admin','org_admin') then
    select count(*) into v_admin_count
      from public.organization_members m
     where m.organization_id = p_organization_id
       and m.role in ('owner','admin','org_admin');
    if v_admin_count <= 1 then
      raise exception using errcode = '55000', message = 'The last workspace administrator cannot be removed.';
    end if;
  end if;

  delete from public.organization_members
   where organization_id = p_organization_id
     and user_id = p_user_id;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    p_organization_id, v_actor, 'organization.member_removed',
    'organization_member', p_user_id,
    pg_catalog.jsonb_build_object(
      'removed_role', v_before.role::text,
      'member_user_id', p_user_id
    )
  );

  return pg_catalog.jsonb_build_object(
    'organization_id', p_organization_id,
    'user_id', p_user_id,
    'removed', true
  );
end;
$function$;

revoke all on function private.change_kyrqen_member_role_impl(uuid,uuid,public.organization_role)
  from public, anon, authenticated;
grant execute on function private.change_kyrqen_member_role_impl(uuid,uuid,public.organization_role)
  to authenticated, service_role;

revoke all on function private.remove_kyrqen_member_impl(uuid,uuid)
  from public, anon, authenticated;
grant execute on function private.remove_kyrqen_member_impl(uuid,uuid)
  to authenticated, service_role;

create or replace function public.change_kyrqen_member_role(
  p_organization_id uuid,
  p_user_id uuid,
  p_role public.organization_role
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.change_kyrqen_member_role_impl(p_organization_id,p_user_id,p_role);
$function$;

create or replace function public.remove_kyrqen_member(
  p_organization_id uuid,
  p_user_id uuid
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.remove_kyrqen_member_impl(p_organization_id,p_user_id);
$function$;

revoke all on function public.change_kyrqen_member_role(uuid,uuid,public.organization_role)
  from public, anon;
grant execute on function public.change_kyrqen_member_role(uuid,uuid,public.organization_role)
  to authenticated, service_role;

revoke all on function public.remove_kyrqen_member(uuid,uuid)
  from public, anon;
grant execute on function public.remove_kyrqen_member(uuid,uuid)
  to authenticated, service_role;

commit;