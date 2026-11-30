begin;

create table if not exists public.organization_notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  inbound_email_event_id uuid references public.inbound_email_events(id) on delete cascade,
  notification_type text not null
    check (notification_type in ('inbound_packet_received','inbound_packet_partial')),
  title text not null,
  body text not null,
  document_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (organization_id,inbound_email_event_id,notification_type)
);

create index if not exists organization_notifications_unread_idx
  on public.organization_notifications(organization_id,created_at desc)
  where read_at is null;

alter table public.organization_notifications enable row level security;
alter table public.organization_notifications force row level security;

revoke all on public.organization_notifications from public,anon,authenticated;
grant select on public.organization_notifications to authenticated;
grant update(read_at) on public.organization_notifications to authenticated;
grant all on public.organization_notifications to service_role;

drop policy if exists organization_notifications_select on public.organization_notifications;
create policy organization_notifications_select
on public.organization_notifications
for select
to authenticated
using (private.is_org_member(organization_id));

drop policy if exists organization_notifications_mark_read on public.organization_notifications;
create policy organization_notifications_mark_read
on public.organization_notifications
for update
to authenticated
using (private.is_org_member(organization_id))
with check (private.is_org_member(organization_id));

comment on table public.organization_notifications is
  'Tenant-scoped operator alerts. Inbound email attachments create draft-only document records; notifications never create or approve shipments.';

commit;