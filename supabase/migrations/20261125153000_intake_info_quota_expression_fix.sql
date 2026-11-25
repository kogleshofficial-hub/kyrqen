begin;

create or replace function private.get_counterparty_intake_info(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_token public.counterparty_intake_tokens%rowtype;
  v_uploaded integer;
  v_reserved integer;
  v_org_name text;
  v_shipment_reference text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select t.* into v_token
    from public.counterparty_intake_tokens as t
   where t.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex')
   limit 1;

  if not found or v_token.revoked_at is not null or v_token.expires_at <= pg_catalog.now() then
    return null;
  end if;

  select count(*) filter (where u.status = 'uploaded'),
         count(*) filter (where u.status = 'reserved' and u.expires_at > pg_catalog.now())
    into v_uploaded, v_reserved
    from public.counterparty_intake_uploads as u
   where u.token_id = v_token.id;

  select o.name, s.reference into v_org_name, v_shipment_reference
    from public.organizations as o
    join public.shipments as s on s.organization_id = o.id
   where o.id = v_token.organization_id and s.id = v_token.shipment_id;

  return pg_catalog.jsonb_build_object(
    'valid', true,
    'organization_name', v_org_name,
    'shipment_reference', v_shipment_reference,
    'label', v_token.label,
    'expires_at', v_token.expires_at,
    'max_files', v_token.max_files,
    'uploaded_files', v_uploaded,
    'reserved_files', v_reserved,
    'remaining_files', greatest(0, v_token.max_files - v_uploaded - v_reserved),
    'max_file_bytes', 4194304,
    'max_total_bytes', v_token.max_total_bytes,
    'recipient_email_required', v_token.recipient_email is not null
  );
end;
$function$;

commit;
