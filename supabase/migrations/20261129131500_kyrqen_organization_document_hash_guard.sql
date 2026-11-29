-- Enforce organization-scoped document fingerprint uniqueness for every
-- ingestion path, including authenticated uploads, inbound email and portal intake.
-- Existing duplicate rows are intentionally preserved for manual reconciliation.

begin;

create or replace function private.guard_organization_document_sha256()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE'
     and new.organization_id is not distinct from old.organization_id
     and new.sha256 is not distinct from old.sha256 then
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(new.organization_id::text),
    pg_catalog.hashtext(new.sha256)
  );

  if exists (
    select 1
      from public.documents as d
     where d.organization_id = new.organization_id
       and d.sha256 = new.sha256
       and d.id is distinct from new.id
  ) then
    raise exception using
      errcode = '23505',
      message = 'DUPLICATE_DOCUMENT_HASH',
      detail = 'A document with this SHA-256 fingerprint already exists in this organization.';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_organization_document_sha256() from public, anon, authenticated;

drop trigger if exists documents_guard_organization_sha256 on public.documents;
create trigger documents_guard_organization_sha256
before insert or update of organization_id, sha256
on public.documents
for each row
execute function private.guard_organization_document_sha256();

commit;
