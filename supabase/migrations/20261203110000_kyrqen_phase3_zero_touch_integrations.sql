begin;

-- Existing tenant intake ledgers already have RLS policies. Force them so table
-- owners do not silently bypass those policies; trusted server-side functions
-- remain owned by the BYPASSRLS postgres role and service_role remains elevated.
alter table public.counterparty_intake_tokens force row level security;
alter table public.counterparty_intake_uploads force row level security;
alter table public.inbound_email_events force row level security;
alter table public.inbound_email_attachments force row level security;

-- Inbound automation may enrich a pending source draft, but it must never
-- synchronise unreviewed candidate values into the operational shipment row.
create or replace function public.sync_document_transport_metadata()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if old.extraction_review_status is distinct from 'approved'
     and new.extraction_review_status = 'approved'
     and new.shipment_id is not null then
    update public.shipments
       set transport_mode = coalesce(nullif(new.extracted_data ->> 'transport_mode', ''), transport_mode),
           air_waybill_number = coalesce(nullif(new.extracted_data ->> 'air_waybill_number', ''), air_waybill_number),
           vehicle_registration = coalesce(nullif(new.extracted_data ->> 'vehicle_registration', ''), vehicle_registration),
           driver_name = coalesce(nullif(new.extracted_data ->> 'driver_name', ''), driver_name),
           country_of_origin = coalesce(nullif(new.extracted_data ->> 'country_of_origin', ''), country_of_origin)
     where organization_id = new.organization_id
       and id = new.shipment_id;
  end if;
  return new;
end;
$function$;

drop trigger if exists documents_sync_transport_metadata on public.documents;
create trigger documents_sync_transport_metadata
  after update of shipment_id, extracted_data, extraction_review_status
  on public.documents
  for each row execute function public.sync_document_transport_metadata();

create or replace function private.finalize_kyrqen_inbound_document_impl(
  p_document_id uuid,
  p_organization_id uuid,
  p_document_type text,
  p_processing_status text,
  p_extracted_data jsonb,
  p_field_evidence jsonb,
  p_missing_fields text[],
  p_processing_error text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_document public.documents%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role required.';
  end if;

  if p_document_id is null or p_organization_id is null
     or p_processing_status not in ('processed', 'needs_review')
     or p_document_type not in (
       'bill_of_lading', 'commercial_invoice', 'packing_list',
       'customs_declaration', 'consignment_note', 'delivery_order',
       'air_waybill', 'certificate_of_origin', 'other', 'unknown'
     )
     or pg_catalog.jsonb_typeof(p_extracted_data) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_field_evidence) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Inbound extraction payload is invalid.';
  end if;

  select d.* into v_document
    from public.documents as d
   where d.id = p_document_id
     and d.organization_id = p_organization_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Inbound document not found.';
  end if;

  if v_document.source_email_message_id is null
     and v_document.source_email_attachment_name is null then
    raise exception using errcode = '42501', message = 'This finalizer is reserved for email-ingested source documents.';
  end if;

  if v_document.extraction_review_status <> 'pending' then
    raise exception using errcode = '55000', message = 'A reviewed document cannot be finalized as a new inbound draft.';
  end if;

  if v_document.processing_status in ('processed', 'needs_review')
     and v_document.extracted_data is not null then
    return pg_catalog.jsonb_build_object(
      'document_id', v_document.id,
      'processing_status', v_document.processing_status,
      'document_type', v_document.document_type,
      'duplicate', true
    );
  end if;

  if v_document.processing_status not in ('uploaded', 'processing', 'failed') then
    raise exception using errcode = '55000', message = 'The inbound document is not in a finalizable state.';
  end if;

  update public.documents
     set document_type = p_document_type::public.document_type,
         processing_status = p_processing_status::public.document_status,
         extracted_data = p_extracted_data,
         field_evidence = p_field_evidence,
         extraction_provider = 'deterministic_pdf_text',
         missing_fields = coalesce(p_missing_fields, array[]::text[]),
         processing_error = nullif(pg_catalog.left(coalesce(p_processing_error, ''), 1000), '')
   where id = p_document_id
     and organization_id = p_organization_id
     and extraction_review_status = 'pending';

  if not found then
    raise exception using errcode = '55000', message = 'Inbound document state changed before draft finalization.';
  end if;

  return pg_catalog.jsonb_build_object(
    'document_id', p_document_id,
    'processing_status', p_processing_status,
    'document_type', p_document_type,
    'duplicate', false
  );
end;
$function$;

revoke all on function private.finalize_kyrqen_inbound_document_impl(uuid,uuid,text,text,jsonb,jsonb,text[],text)
  from public, anon, authenticated;

create or replace function public.finalize_kyrqen_inbound_document(
  p_document_id uuid,
  p_organization_id uuid,
  p_document_type text,
  p_processing_status text,
  p_extracted_data jsonb,
  p_field_evidence jsonb,
  p_missing_fields text[],
  p_processing_error text
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select private.finalize_kyrqen_inbound_document_impl(
    p_document_id, p_organization_id, p_document_type, p_processing_status,
    p_extracted_data, p_field_evidence, p_missing_fields, p_processing_error
  );
$function$;

revoke all on function public.finalize_kyrqen_inbound_document(uuid,uuid,text,text,jsonb,jsonb,text[],text)
  from public, anon, authenticated;
grant execute on function public.finalize_kyrqen_inbound_document(uuid,uuid,text,text,jsonb,jsonb,text[],text)
  to service_role;

comment on function public.finalize_kyrqen_inbound_document(uuid,uuid,text,text,jsonb,jsonb,text[],text)
  is 'Service-only persistence of deterministic, source-evidenced email extraction candidates. Never commits or links shipment fields.';


-- Shipment operator assignment is tenant-bound to an existing organization member.
create table if not exists public.shipment_operator_assignments (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  assigned_user_id uuid not null,
  assigned_by uuid not null references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, shipment_id),
  constraint shipment_operator_assignments_shipment_fk
    foreign key (organization_id, shipment_id)
    references public.shipments (organization_id, id) on delete cascade,
  constraint shipment_operator_assignments_member_fk
    foreign key (organization_id, assigned_user_id)
    references public.organization_members (organization_id, user_id) on delete cascade
);

alter table public.shipment_operator_assignments enable row level security;
alter table public.shipment_operator_assignments force row level security;
drop policy if exists shipment_operator_assignments_member_read on public.shipment_operator_assignments;
create policy shipment_operator_assignments_member_read
  on public.shipment_operator_assignments for select to authenticated
  using (private.is_org_member(organization_id));

revoke all on public.shipment_operator_assignments from anon, authenticated;
grant select on public.shipment_operator_assignments to authenticated;
grant all on public.shipment_operator_assignments to service_role;

create or replace function private.assign_kyrqen_shipment_operator_impl(
  p_organization_id uuid,
  p_shipment_id uuid,
  p_assigned_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if p_organization_id is null or p_shipment_id is null then
    raise exception using errcode = '22023', message = 'Workspace and shipment identifiers are required.';
  end if;
  if not private.is_org_member(
    p_organization_id,
    array['owner','admin','org_admin','ops','senior_operator']::public.organization_role[]
  ) then
    raise exception using errcode = '42501', message = 'Your workspace role cannot assign shipment operators.';
  end if;
  if not exists (
    select 1 from public.shipments
     where organization_id = p_organization_id and id = p_shipment_id
  ) then
    raise exception using errcode = 'P0002', message = 'Shipment not found in this workspace.';
  end if;

  if p_assigned_user_id is null then
    delete from public.shipment_operator_assignments
     where organization_id = p_organization_id and shipment_id = p_shipment_id;
  else
    if not exists (
      select 1 from public.organization_members
       where organization_id = p_organization_id
         and user_id = p_assigned_user_id
         and role = any(array['owner','admin','org_admin','ops','senior_operator','junior_clerk']::public.organization_role[])
    ) then
      raise exception using errcode = '22023', message = 'The assigned operator must be a member of this workspace.';
    end if;
    insert into public.shipment_operator_assignments (
      organization_id, shipment_id, assigned_user_id, assigned_by, assigned_at, updated_at
    ) values (
      p_organization_id, p_shipment_id, p_assigned_user_id, v_actor, pg_catalog.now(), pg_catalog.now()
    )
    on conflict (organization_id, shipment_id) do update
      set assigned_user_id = excluded.assigned_user_id,
          assigned_by = excluded.assigned_by,
          assigned_at = pg_catalog.now(),
          updated_at = pg_catalog.now();
  end if;

  insert into public.audit_logs (
    organization_id, actor_id, action, entity_type, entity_id, metadata
  ) values (
    p_organization_id, v_actor, 'shipment.operator_assignment_changed',
    'shipment', p_shipment_id,
    pg_catalog.jsonb_build_object('assigned_user_id', p_assigned_user_id)
  );

  return pg_catalog.jsonb_build_object(
    'organization_id', p_organization_id,
    'shipment_id', p_shipment_id,
    'assigned_user_id', p_assigned_user_id
  );
end;
$function$;

revoke all on function private.assign_kyrqen_shipment_operator_impl(uuid,uuid,uuid) from public, anon, authenticated;

create or replace function public.assign_kyrqen_shipment_operator(
  p_organization_id uuid,
  p_shipment_id uuid,
  p_assigned_user_id uuid
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select private.assign_kyrqen_shipment_operator_impl(
    p_organization_id, p_shipment_id, p_assigned_user_id
  );
$function$;

revoke all on function public.assign_kyrqen_shipment_operator(uuid,uuid,uuid) from public, anon;
grant execute on function public.assign_kyrqen_shipment_operator(uuid,uuid,uuid) to authenticated;

alter table public.organization_notifications
  add column if not exists recipient_user_id uuid references auth.users(id) on delete cascade;

create index if not exists idx_organization_notifications_recipient_created
  on public.organization_notifications (recipient_user_id, created_at desc)
  where recipient_user_id is not null;

drop policy if exists organization_notifications_select on public.organization_notifications;
create policy organization_notifications_select
  on public.organization_notifications for select to authenticated
  using (
    private.is_org_member(organization_id)
    and (recipient_user_id is null or recipient_user_id = (select auth.uid()))
  );

drop policy if exists organization_notifications_mark_read on public.organization_notifications;
create policy organization_notifications_mark_read
  on public.organization_notifications for update to authenticated
  using (
    private.is_org_member(organization_id)
    and (recipient_user_id is null or recipient_user_id = (select auth.uid()))
  )
  with check (
    private.is_org_member(organization_id)
    and (recipient_user_id is null or recipient_user_id = (select auth.uid()))
  );

revoke all on public.organization_notifications from anon, authenticated;
grant select, update (read_at) on public.organization_notifications to authenticated;
grant all on public.organization_notifications to service_role;


-- Supabase Cron drives the durable webhook outbox every 15 minutes.
-- The reusable CRON_SECRET stays in Vault; pg_net only queues a short-lived HMAC.
create extension if not exists pg_net with schema extensions;

do $webhook_outbox_cron$
begin
  if not exists (
    select 1
      from vault.secrets
     where name = 'kyrqen_webhook_outbox_cron_secret'
  ) then
    raise exception 'Missing Vault secret kyrqen_webhook_outbox_cron_secret. Configure the Vercel CRON_SECRET in Supabase Vault before applying Phase 3.';
  end if;

  if not exists (
    select 1
      from cron.job
     where jobname = 'kyrqen-webhook-outbox-dispatch-15m'
  ) then
    perform cron.schedule(
      'kyrqen-webhook-outbox-dispatch-15m',
      '*/15 * * * *',
      $dispatch$
        with request_data as (
          select
            '{}'::jsonb as payload,
            extract(epoch from pg_catalog.clock_timestamp())::bigint::text as sent_at,
            (
              select decrypted_secret
                from vault.decrypted_secrets
               where name = 'kyrqen_webhook_outbox_cron_secret'
            ) as secret
        )
        select net.http_post(
          url := 'https://kyrqenpro.vercel.app/api/cron/webhook-outbox',
          body := payload,
          headers := pg_catalog.jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Kyrqen-Cron-Timestamp', sent_at,
            'X-Kyrqen-Cron-Signature',
              'sha256=' || pg_catalog.encode(
                extensions.hmac(sent_at || '.' || payload::text, secret, 'sha256'),
                'hex'
              )
          ),
          timeout_milliseconds := 55000
        )
        from request_data
        where secret is not null;
      $dispatch$
    );
  end if;
end;
$webhook_outbox_cron$;

comment on function public.finalize_kyrqen_inbound_document(uuid,uuid,text,text,jsonb,jsonb,text[],text)
  is 'Service-only persistence of deterministic, source-evidenced email extraction candidates. Never commits or links shipment fields.';

commit;
