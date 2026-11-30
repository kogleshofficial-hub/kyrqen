begin;

create index if not exists organization_notifications_event_fk_idx
  on public.organization_notifications(inbound_email_event_id);

create index if not exists organization_usage_reservations_month_fk_idx
  on public.organization_usage_reservations(organization_id,usage_month);

create index if not exists organization_webhook_endpoints_created_by_fk_idx
  on public.organization_webhook_endpoints(created_by);

create index if not exists organization_webhook_outbox_org_fk_idx
  on public.organization_webhook_outbox(organization_id);

create index if not exists organization_webhook_outbox_audit_fk_idx
  on public.organization_webhook_outbox(source_audit_log_id);

create index if not exists shipment_approval_idempotency_actor_fk_idx
  on public.shipment_approval_idempotency(actor_id);

create index if not exists shipment_approval_idempotency_document_fk_idx
  on public.shipment_approval_idempotency(document_id);

commit;