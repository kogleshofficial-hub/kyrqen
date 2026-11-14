-- Restricted server-only storage for stable opaque public-tracking tokens.
begin;
create table if not exists public.public_tracking_secrets (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_id uuid not null,
  token text not null check (length(token) between 32 and 128),
  created_at timestamptz not null default now(),
  primary key (organization_id, shipment_id),
  foreign key (organization_id, shipment_id)
    references public.shipments(organization_id, id) on delete cascade
);
alter table public.public_tracking_secrets enable row level security;
revoke all on public.public_tracking_secrets from public, anon, authenticated;
commit;
