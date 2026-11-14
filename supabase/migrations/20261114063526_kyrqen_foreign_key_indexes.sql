-- Supporting indexes for foreign-key lookups and referential actions.
-- Safe to apply on the fresh Kyrqen schema; no data is modified.

create index if not exists idx_audit_logs_actor_id
  on public.audit_logs(actor_id);

create index if not exists idx_documents_org_shipment
  on public.documents(organization_id, shipment_id);

create index if not exists idx_organizations_created_by
  on public.organizations(created_by);

create index if not exists idx_shipments_created_by
  on public.shipments(created_by);

create index if not exists idx_shipments_updated_by
  on public.shipments(updated_by);

create index if not exists idx_tracking_events_created_by
  on public.tracking_events(created_by);
