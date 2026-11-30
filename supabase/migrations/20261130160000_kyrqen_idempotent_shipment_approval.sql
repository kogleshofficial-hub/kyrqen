begin;

create table if not exists public.shipment_approval_idempotency (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_-]{20,100}$'),
  document_id uuid not null references public.documents(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (organization_id,idempotency_key)
);

alter table public.shipment_approval_idempotency enable row level security;
alter table public.shipment_approval_idempotency force row level security;
revoke all on public.shipment_approval_idempotency from public,anon,authenticated;
grant all on public.shipment_approval_idempotency to service_role;

create policy shipment_approval_idempotency_no_client_access
on public.shipment_approval_idempotency
for all to anon,authenticated
using (false)
with check (false);

create or replace function private.approve_shipment_draft_idempotent_impl(
  p_document_id uuid,
  p_override_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_organization_id uuid;
  v_existing public.shipment_approval_idempotency%rowtype;
  v_result jsonb;
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if p_document_id is null then
    raise exception using errcode = '22023', message = 'A document identifier is required.';
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{20,100}$' then
    raise exception using errcode = '22023', message = 'A valid approval idempotency key is required.';
  end if;

  select d.organization_id
    into v_organization_id
    from public.documents d
   where d.id = p_document_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;

  -- Serialize concurrent clicks/retries using a key scoped to the tenant.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_organization_id::text || ':' || p_idempotency_key, 0)
  );

  select * into v_existing
    from public.shipment_approval_idempotency i
   where i.organization_id = v_organization_id
     and i.idempotency_key = p_idempotency_key;

  if found then
    if v_existing.document_id <> p_document_id or v_existing.actor_id <> v_actor then
      raise exception using errcode = '23505', message = 'This idempotency key was already used for a different approval request.';
    end if;
    return v_existing.response || pg_catalog.jsonb_build_object('idempotent_replay',true);
  end if;

  -- The existing approval implementation rechecks membership, pending state,
  -- completeness, duplicate matching, container/AWB check digits and audit
  -- writes. Shipment creation and outbox trigger remain in that transaction.
  v_result := private.approve_shipment_draft_impl(p_document_id,p_override_reason);

  insert into public.shipment_approval_idempotency(
    organization_id,idempotency_key,document_id,actor_id,response
  ) values (
    v_organization_id,p_idempotency_key,p_document_id,v_actor,v_result
  );

  return v_result || pg_catalog.jsonb_build_object('idempotent_replay',false);
end;
$function$;

revoke all on function private.approve_shipment_draft_idempotent_impl(uuid,text,text)
  from public,anon,authenticated;
grant execute on function private.approve_shipment_draft_idempotent_impl(uuid,text,text)
  to authenticated;

create or replace function public.approve_shipment_draft_idempotent(
  p_document_id uuid,
  p_override_reason text,
  p_idempotency_key text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.approve_shipment_draft_idempotent_impl(
    p_document_id,p_override_reason,p_idempotency_key
  );
$function$;

revoke all on function public.approve_shipment_draft_idempotent(uuid,text,text)
  from public,anon;
grant execute on function public.approve_shipment_draft_idempotent(uuid,text,text)
  to authenticated;

commit;