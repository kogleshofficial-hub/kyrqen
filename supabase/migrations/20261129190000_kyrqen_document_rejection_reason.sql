begin;

create or replace function private.reject_kyrqen_document_with_reason_impl(
  p_document_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_organization_id uuid;
  v_reason text := nullif(pg_catalog.btrim(coalesce(p_reason, '')), '');
  v_result jsonb;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null then
    raise exception using errcode = '22023', message = 'A document identifier is required.';
  end if;

  if v_reason is null or pg_catalog.length(v_reason) not between 10 and 2000 then
    raise exception using errcode = '22023', message = 'A rejection reason of 10–2000 characters is required.';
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

  v_result := private.reject_kyrqen_document_impl(p_document_id);

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    v_organization_id,
    v_actor,
    'document.review_rejection_reason',
    'document',
    p_document_id,
    pg_catalog.jsonb_build_object(
      'reason', v_reason,
      'decision', 'reject'
    )
  );

  return v_result || pg_catalog.jsonb_build_object('reason_recorded', true);
end;
$function$;

create or replace function public.reject_kyrqen_document_with_reason(
  p_document_id uuid,
  p_reason text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.reject_kyrqen_document_with_reason_impl(p_document_id, p_reason);
$function$;

revoke all on function private.reject_kyrqen_document_with_reason_impl(uuid, text) from public, anon;
grant execute on function private.reject_kyrqen_document_with_reason_impl(uuid, text) to authenticated;

revoke all on function public.reject_kyrqen_document_with_reason(uuid, text) from public, anon;
grant execute on function public.reject_kyrqen_document_with_reason(uuid, text) to authenticated;

commit;
