begin;

alter table public.documents
  add column if not exists source_file_purged_at timestamptz;

create index if not exists documents_retention_candidates_idx
  on public.documents(organization_id,created_at)
  where source_file_purged_at is null
    and extraction_review_status in ('approved','rejected');

create or replace function private.list_kyrqen_retention_candidates_impl(p_limit integer default 100)
returns table(
  document_id uuid,
  organization_id uuid,
  storage_path text,
  file_name text,
  created_at timestamptz,
  retention_days smallint
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role required.';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception using errcode = '22023', message = 'Retention batch size is invalid.';
  end if;

  return query
  select d.id,d.organization_id,d.storage_path,d.file_name,d.created_at,o.retention_days
  from public.documents d
  join public.organizations o on o.id=d.organization_id
  where d.source_file_purged_at is null
    and d.extraction_review_status in ('approved','rejected')
    and d.created_at <= pg_catalog.now() - pg_catalog.make_interval(days => o.retention_days)
  order by d.created_at asc
  limit p_limit;
end;
$function$;

create or replace function private.mark_kyrqen_source_purged_impl(p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_document public.documents%rowtype;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role required.';
  end if;
  if p_document_id is null then
    raise exception using errcode = '22023', message = 'Document identifier is required.';
  end if;

  select * into v_document
  from public.documents d
  where d.id=p_document_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;
  if v_document.source_file_purged_at is not null then
    return pg_catalog.jsonb_build_object('success',true,'already_purged',true);
  end if;
  if v_document.extraction_review_status not in ('approved','rejected') then
    raise exception using errcode = '55000', message = 'Unreviewed source documents cannot be purged by the scheduled retention job.';
  end if;

  update public.documents
     set source_file_purged_at = pg_catalog.now()
   where id=p_document_id;

  insert into public.audit_logs(
    organization_id,actor_id,action,entity_type,entity_id,metadata
  ) values (
    v_document.organization_id,null,'document.source_file_purged',
    'document',v_document.id,
    pg_catalog.jsonb_build_object(
      'file_name',v_document.file_name,
      'source_file_purged_at',pg_catalog.now(),
      'retention_policy','organization_retention_days',
      'metadata_preserved',true
    )
  );

  return pg_catalog.jsonb_build_object(
    'success',true,
    'already_purged',false,
    'document_id',p_document_id
  );
end;
$function$;

revoke all on function private.list_kyrqen_retention_candidates_impl(integer)
  from public,anon,authenticated;
grant execute on function private.list_kyrqen_retention_candidates_impl(integer)
  to service_role;

revoke all on function private.mark_kyrqen_source_purged_impl(uuid)
  from public,anon,authenticated;
grant execute on function private.mark_kyrqen_source_purged_impl(uuid)
  to service_role;

create or replace function public.list_kyrqen_retention_candidates(p_limit integer default 100)
returns table(
  document_id uuid,
  organization_id uuid,
  storage_path text,
  file_name text,
  created_at timestamptz,
  retention_days smallint
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.list_kyrqen_retention_candidates_impl(p_limit);
$function$;

create or replace function public.mark_kyrqen_source_purged(p_document_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.mark_kyrqen_source_purged_impl(p_document_id);
$function$;

revoke all on function public.list_kyrqen_retention_candidates(integer)
  from public,anon,authenticated;
grant execute on function public.list_kyrqen_retention_candidates(integer)
  to service_role;

revoke all on function public.mark_kyrqen_source_purged(uuid)
  from public,anon,authenticated;
grant execute on function public.mark_kyrqen_source_purged(uuid)
  to service_role;

comment on column public.documents.source_file_purged_at is
  'Timestamp when the private source PDF was removed by the organization retention policy. Extracted fields, evidence metadata and audit events remain.';
comment on function public.list_kyrqen_retention_candidates(integer) is
  'Service-role-only retention scan. Only approved or rejected documents older than the owning organization retention window are returned.';

commit;