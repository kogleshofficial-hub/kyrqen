
-- KYRQEN V2 OPERATIONS WORKFLOWS
-- Additive schema only: risk context, controlled public tracking, inbound events,
-- outbound notification audit, and invoice audit records.

begin;

alter table public.organizations add column if not exists inbound_email_alias text;
update public.organizations set inbound_email_alias = lower(slug) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8) where inbound_email_alias is null;
alter table public.organizations alter column inbound_email_alias set not null;
create unique index if not exists organizations_inbound_email_alias_uidx on public.organizations (lower(inbound_email_alias));

alter table public.shipments
  add column if not exists risk_level text not null default 'on_track' check (risk_level in ('on_track', 'at_risk', 'critical_delay')),
  add column if not exists demurrage_deadline timestamptz,
  add column if not exists estimated_demurrage_daily_rate numeric(14,2) check (estimated_demurrage_daily_rate is null or estimated_demurrage_daily_rate >= 0),
  add column if not exists demurrage_currency char(3) check (demurrage_currency is null or demurrage_currency ~ '^[A-Z]{3}$'),
  add column if not exists customs_required boolean not null default false,
  add column if not exists consignee_email text,
  add column if not exists consignee_phone text,
  add column if not exists consignee_notification_consent_at timestamptz,
  add column if not exists public_tracking_token_hash char(64),
  add column if not exists public_tracking_enabled boolean not null default false;

create unique index if not exists shipments_public_tracking_token_hash_uidx on public.shipments (public_tracking_token_hash) where public_tracking_token_hash is not null;
create index if not exists shipments_risk_deadline_idx on public.shipments (organization_id, demurrage_deadline) where status not in ('delivered');

create table if not exists public.inbound_email_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('postmark', 'resend')),
  provider_message_id text not null,
  sender text,
  subject text,
  attachments_count integer not null default 0 check (attachments_count between 0 and 50),
  processing_status text not null default 'received' check (processing_status in ('received', 'processing', 'processed', 'partial', 'failed')),
  processing_error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_message_id),
  unique (organization_id, id)
);
create index if not exists inbound_email_events_org_received_idx on public.inbound_email_events (organization_id, received_at desc);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  channel text not null check (channel in ('email', 'whatsapp')),
  milestone text not null check (milestone in ('departed_origin', 'arrived_at_port', 'customs_cleared', 'out_for_delivery')),
  recipient text not null,
  idempotency_key text not null,
  provider_message_id text,
  delivery_status text not null default 'queued' check (delivery_status in ('queued', 'sent', 'failed')),
  error_code text,
  sent_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, shipment_id) references public.shipments (organization_id, id) on delete cascade,
  unique (organization_id, idempotency_key),
  unique (organization_id, id)
);
create index if not exists notification_deliveries_shipment_created_idx on public.notification_deliveries (organization_id, shipment_id, created_at desc);

create table if not exists public.invoice_audits (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid,
  quote_document_id uuid,
  invoice_document_id uuid,
  status text not null default 'needs_review' check (status in ('needs_review', 'reviewed', 'disputed', 'resolved')),
  currency char(3) check (currency is null or currency ~ '^[A-Z]{3}$'),
  quoted_total numeric(14,2),
  invoiced_total numeric(14,2),
  discrepancy_total numeric(14,2),
  findings jsonb not null default '[]'::jsonb,
  dispute_email_draft text,
  reviewed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, shipment_id) references public.shipments (organization_id, id) on delete set null (shipment_id),
  foreign key (organization_id, quote_document_id) references public.documents (organization_id, id) on delete set null (quote_document_id),
  foreign key (organization_id, invoice_document_id) references public.documents (organization_id, id) on delete set null (invoice_document_id),
  unique (organization_id, id)
);
create index if not exists invoice_audits_org_created_idx on public.invoice_audits (organization_id, created_at desc);

create or replace function private.assign_inbound_email_alias()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.inbound_email_alias is null or length(trim(new.inbound_email_alias)) = 0 then
    new.inbound_email_alias := lower(new.slug) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  end if;
  return new;
end;
$$;
revoke all on function private.assign_inbound_email_alias() from public, anon, authenticated;
drop trigger if exists organizations_assign_inbound_email_alias on public.organizations;
create trigger organizations_assign_inbound_email_alias before insert on public.organizations for each row execute function private.assign_inbound_email_alias();

alter table public.inbound_email_events enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.invoice_audits enable row level security;

drop policy if exists inbound_email_events_select on public.inbound_email_events;
create policy inbound_email_events_select on public.inbound_email_events for select to authenticated using (private.is_org_member(organization_id, array['owner', 'admin']::public.organization_role[]));
drop policy if exists notification_deliveries_select on public.notification_deliveries;
create policy notification_deliveries_select on public.notification_deliveries for select to authenticated using (private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[]));
drop policy if exists notification_deliveries_insert on public.notification_deliveries;
create policy notification_deliveries_insert on public.notification_deliveries for insert to authenticated with check (created_by = (select auth.uid()) and private.is_org_member(organization_id, array['owner', 'admin', 'ops']::public.organization_role[]));
drop policy if exists invoice_audits_select on public.invoice_audits;
create policy invoice_audits_select on public.invoice_audits for select to authenticated using (private.is_org_member(organization_id, array['owner', 'admin', 'finance']::public.organization_role[]));
drop policy if exists invoice_audits_insert on public.invoice_audits;
create policy invoice_audits_insert on public.invoice_audits for insert to authenticated with check (created_by = (select auth.uid()) and private.is_org_member(organization_id, array['owner', 'admin', 'finance']::public.organization_role[]));
drop policy if exists invoice_audits_update on public.invoice_audits;
create policy invoice_audits_update on public.invoice_audits for update to authenticated using (private.is_org_member(organization_id, array['owner', 'admin', 'finance']::public.organization_role[])) with check (private.is_org_member(organization_id, array['owner', 'admin', 'finance']::public.organization_role[]));

revoke all on public.inbound_email_events, public.notification_deliveries, public.invoice_audits from anon;
grant select on public.inbound_email_events, public.notification_deliveries, public.invoice_audits to authenticated;
grant insert on public.notification_deliveries, public.invoice_audits to authenticated;
grant update (status, currency, quoted_total, invoiced_total, discrepancy_total, findings, dispute_email_draft, reviewed_at) on public.invoice_audits to authenticated;
grant insert (consignee_email, consignee_phone, consignee_notification_consent_at, customs_required, demurrage_deadline, estimated_demurrage_daily_rate, demurrage_currency) on public.shipments to authenticated;
grant update (risk_level, demurrage_deadline, estimated_demurrage_daily_rate, demurrage_currency, customs_required, consignee_email, consignee_phone, consignee_notification_consent_at, public_tracking_token_hash, public_tracking_enabled) on public.shipments to authenticated;

commit;
