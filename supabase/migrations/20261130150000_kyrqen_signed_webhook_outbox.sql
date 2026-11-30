begin;

create table if not exists public.organization_webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  endpoint_url text not null check (endpoint_url ~ '^https://'),
  description text not null default '',
  encrypted_secret text not null,
  secret_iv text not null,
  secret_auth_tag text not null,
  secret_key_version smallint not null default 1,
  event_types text[] not null default array['shipment.approved']::text[],
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz,
  last_failure_at timestamptz,
  check (cardinality(event_types) > 0),
  check (event_types <@ array['shipment.approved']::text[])
);

create table if not exists public.organization_webhook_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  endpoint_id uuid not null references public.organization_webhook_endpoints(id) on delete cascade,
  source_audit_log_id uuid not null references public.audit_logs(id) on delete cascade,
  event_type text not null,
  idempotency_key text not null,
  payload jsonb not null,
  delivery_status text not null default 'queued'
    check (delivery_status in ('queued','processing','retry','delivered','failed')),
  attempt_count smallint not null default 0 check (attempt_count between 0 and 20),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  delivered_at timestamptz,
  last_http_status integer,
  last_error_code text,
  created_at timestamptz not null default now(),
  unique (endpoint_id,idempotency_key)
);

create index if not exists organization_webhook_outbox_due_idx
  on public.organization_webhook_outbox(delivery_status,next_attempt_at,created_at)
  where delivery_status in ('queued','retry');

create index if not exists organization_webhook_endpoints_org_idx
  on public.organization_webhook_endpoints(organization_id,created_at desc);

alter table public.organization_webhook_endpoints enable row level security;
alter table public.organization_webhook_endpoints force row level security;
alter table public.organization_webhook_outbox enable row level security;
alter table public.organization_webhook_outbox force row level security;

revoke all on public.organization_webhook_endpoints from public,anon,authenticated;
revoke all on public.organization_webhook_outbox from public,anon,authenticated;
grant all on public.organization_webhook_endpoints to service_role;
grant all on public.organization_webhook_outbox to service_role;

create policy organization_webhook_endpoints_no_client_access
on public.organization_webhook_endpoints
for all to anon,authenticated using (false) with check (false);

create policy organization_webhook_outbox_no_client_access
on public.organization_webhook_outbox
for all to anon,authenticated using (false) with check (false);

create or replace function private.enqueue_kyrqen_approved_webhooks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_type text := 'shipment.approved';
  v_shipment_id uuid;
  v_document_id uuid;
  v_payload jsonb;
begin
  if new.action <> 'document.review_approved' then
    return new;
  end if;

  v_document_id := new.entity_id;
  v_shipment_id := nullif(new.metadata ->> 'shipment_id','')::uuid;

  if v_shipment_id is null or v_document_id is null then
    return new;
  end if;

  v_payload := pg_catalog.jsonb_build_object(
    'id', new.id,
    'type', v_event_type,
    'created_at', new.created_at,
    'organization_id', new.organization_id,
    'data', pg_catalog.jsonb_build_object(
      'shipment_id', v_shipment_id,
      'document_id', v_document_id,
      'document_type', new.metadata ->> 'document_type',
      'document_sha256', new.metadata ->> 'document_sha256'
    )
  );

  insert into public.organization_webhook_outbox(
    organization_id,endpoint_id,source_audit_log_id,event_type,idempotency_key,payload
  )
  select
    endpoint.organization_id,
    endpoint.id,
    new.id,
    v_event_type,
    new.id::text,
    v_payload
  from public.organization_webhook_endpoints endpoint
  where endpoint.organization_id = new.organization_id
    and endpoint.enabled = true
    and v_event_type = any(endpoint.event_types)
  on conflict (endpoint_id,idempotency_key) do nothing;

  return new;
end;
$function$;

revoke all on function private.enqueue_kyrqen_approved_webhooks() from public,anon,authenticated;

drop trigger if exists audit_logs_enqueue_approved_webhooks on public.audit_logs;
create trigger audit_logs_enqueue_approved_webhooks
after insert on public.audit_logs
for each row
execute function private.enqueue_kyrqen_approved_webhooks();

comment on table public.organization_webhook_endpoints is
  'Tenant-isolated outbound webhook destinations. Signing secrets are encrypted by the application and are never readable through PostgREST.';
comment on table public.organization_webhook_outbox is
  'Transactional outbound webhook outbox. Approval events are queued in the same transaction as immutable approval audit records.';

commit;