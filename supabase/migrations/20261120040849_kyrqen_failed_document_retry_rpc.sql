-- Safe retry for failed document uploads without creating duplicate Storage objects.
-- Only the original uploader with an authorized tenant role can restart a
-- failed, unreviewed document. The source file and SHA-256 record are retained.

begin;

create or replace function public.begin_kyrqen_document_retry(
  p_document_id uuid,
  p_organization_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_document public.documents%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_document_id is null or p_organization_id is null then
    raise exception using errcode = '22023', message = 'Document and organization identifiers are required.';
  end if;

  if not private.is_org_member(
    p_organization_id,
    array['owner', 'admin', 'ops']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to retry this document.';
  end if;

  select d.*
    into v_document
    from public.documents as d
   where d.id = p_document_id
     and d.organization_id = p_organization_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found in this organization.';
  end if;

  if v_document.uploaded_by is distinct from v_user_id then
    raise exception using errcode = '42501', message = 'Only the uploading user can retry this document.';
  end if;

  if v_document.processing_status <> 'failed'::public.document_status
     or v_document.shipment_id is not null
     or v_document.extraction_review_status <> 'pending' then
    raise exception using errcode = '55000', message = 'Only an unreviewed failed document can be retried.';
  end if;

  update public.documents
     set processing_status = 'processing'::public.document_status,
         processing_error = null
   where id = p_document_id
     and organization_id = p_organization_id
     and uploaded_by = v_user_id
     and processing_status = 'failed'::public.document_status
     and shipment_id is null
     and extraction_review_status = 'pending';

  if not found then
    raise exception using errcode = '55000', message = 'Document retry state changed before it could be restarted.';
  end if;

  return pg_catalog.jsonb_build_object(
    'document_id', p_document_id,
    'processing_status', 'processing'
  );
end;
$function$;

revoke all on function public.begin_kyrqen_document_retry(uuid, uuid)
  from public, anon;

grant execute on function public.begin_kyrqen_document_retry(uuid, uuid)
  to authenticated;

comment on function public.begin_kyrqen_document_retry(uuid, uuid) is
'Allows only the original uploader in an authorized tenant role to restart a failed, unreviewed document without changing its stored file or granting direct table UPDATE access.';

commit;
