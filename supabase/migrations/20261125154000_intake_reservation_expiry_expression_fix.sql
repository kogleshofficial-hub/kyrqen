begin;

create or replace function private.prepare_counterparty_intake_upload(
  p_token text, p_file_name text, p_content_type text, p_file_size bigint,
  p_contributor_name text, p_contributor_email text, p_contributor_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_token public.counterparty_intake_tokens%rowtype;
  v_file_name text;
  v_upload_id uuid;
  v_storage_path text;
  v_used_files integer;
  v_used_bytes bigint;
  v_contributor_name text := nullif(pg_catalog.btrim(coalesce(p_contributor_name, '')), '');
  v_contributor_email text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_contributor_email, ''))), '');
  v_contributor_note text := nullif(pg_catalog.btrim(coalesce(p_contributor_note, '')), '');
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '42501', message = 'This intake link is invalid or expired.';
  end if;

  if p_content_type is distinct from 'application/pdf'
     or p_file_size is null or p_file_size not between 1 and 4194304
     or p_file_name is null or pg_catalog.length(p_file_name) not between 5 and 150
     or p_file_name !~* '\.pdf$' or p_file_name ~ '[/\\]' then
    raise exception using errcode = '22023', message = 'Only PDF files up to 4 MiB are accepted.';
  end if;

  if v_contributor_name is not null and pg_catalog.length(v_contributor_name) > 100 then
    raise exception using errcode = '22023', message = 'Contributor name is too long.';
  end if;
  if v_contributor_email is not null and (
    pg_catalog.length(v_contributor_email) > 254
    or v_contributor_email !~* '^[A-Z0-9._+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
  ) then
    raise exception using errcode = '22023', message = 'Contributor email is invalid.';
  end if;
  if v_contributor_note is not null and pg_catalog.length(v_contributor_note) > 2000 then
    raise exception using errcode = '22023', message = 'Contributor note is too long.';
  end if;

  select t.* into v_token
    from public.counterparty_intake_tokens as t
   where t.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;

  if not found or v_token.revoked_at is not null or v_token.expires_at <= pg_catalog.now() then
    raise exception using errcode = '42501', message = 'This intake link is invalid or expired.';
  end if;

  if v_token.recipient_email is not null
     and v_contributor_email is distinct from v_token.recipient_email then
    raise exception using errcode = '42501', message = 'This intake link requires the intended recipient email address.';
  end if;

  select count(*), coalesce(sum(u.file_size), 0)
    into v_used_files, v_used_bytes
    from public.counterparty_intake_uploads as u
   where u.token_id = v_token.id
     and (u.status = 'uploaded' or (u.status = 'reserved' and u.expires_at > pg_catalog.now()));

  if v_used_files >= v_token.max_files or v_used_bytes + p_file_size > v_token.max_total_bytes then
    raise exception using errcode = '54000', message = 'This intake link has reached its upload allowance.';
  end if;

  v_file_name := pg_catalog.left(pg_catalog.regexp_replace(p_file_name, '[^A-Za-z0-9._ -]', '_', 'g'), 140);
  v_upload_id := gen_random_uuid();
  v_storage_path := v_token.organization_id::text || '/portal/' || v_token.id::text || '/' || v_upload_id::text || '/' || v_file_name;

  insert into public.counterparty_intake_uploads (
    id, organization_id, shipment_id, token_id, storage_path, file_name,
    content_type, file_size, contributor_name, contributor_email,
    contributor_note, status, expires_at
  ) values (
    v_upload_id, v_token.organization_id, v_token.shipment_id, v_token.id, v_storage_path, v_file_name,
    p_content_type, p_file_size, v_contributor_name, v_contributor_email,
    v_contributor_note, 'reserved',
    least(v_token.expires_at, pg_catalog.now() + interval '30 minutes')
  );

  return pg_catalog.jsonb_build_object(
    'upload_id', v_upload_id, 'storage_path', v_storage_path,
    'file_name', v_file_name, 'file_size', p_file_size,
    'expires_at', least(v_token.expires_at, pg_catalog.now() + interval '30 minutes')
  );
end;
$function$;

commit;
