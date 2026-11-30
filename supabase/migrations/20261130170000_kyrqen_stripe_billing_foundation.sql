begin;

alter table public.organizations
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists billing_status text not null default 'free'
    check (billing_status in ('free','active','trialing','past_due','canceled','unpaid')),
  add column if not exists billing_period_end timestamptz;

create unique index if not exists organizations_stripe_customer_id_uidx
  on public.organizations(stripe_customer_id)
  where stripe_customer_id is not null;

create unique index if not exists organizations_stripe_subscription_id_uidx
  on public.organizations(stripe_subscription_id)
  where stripe_subscription_id is not null;

create table if not exists public.billing_webhook_events (
  provider_event_id text primary key,
  event_type text not null,
  organization_id uuid references public.organizations(id) on delete set null,
  processing_status text not null default 'processing'
    check (processing_status in ('processing','processed','failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error_code text
);

alter table public.billing_webhook_events enable row level security;
alter table public.billing_webhook_events force row level security;
revoke all on public.billing_webhook_events from public,anon,authenticated;
grant all on public.billing_webhook_events to service_role;

create policy billing_webhook_events_no_client_access
on public.billing_webhook_events
for all to anon,authenticated
using (false)
with check (false);

comment on table public.billing_webhook_events is
  'Stripe webhook event idempotency ledger. Only signature-verified events processed by the service role may update organization billing plans.';

commit;