begin;

-- Cover every FK reported by the live Supabase performance advisor. The
-- affected tables are currently small; these indexes avoid sequential scans
-- during parent-row updates/deletes and support tenant-scoped joins. Existing
-- indexes and constraints are preserved.

create index if not exists idx_counterparty_intake_tokens_created_by_fk
  on public.counterparty_intake_tokens (created_by);

create index if not exists idx_counterparty_intake_uploads_document_org_fk
  on public.counterparty_intake_uploads (organization_id, document_id);

create index if not exists idx_counterparty_intake_uploads_token_org_fk
  on public.counterparty_intake_uploads (organization_id, token_id);

create index if not exists idx_document_reconciliations_bl_org_fk
  on public.document_reconciliations (organization_id, bill_of_lading_document_id);

create index if not exists idx_document_reconciliations_created_by_fk
  on public.document_reconciliations (created_by);

create index if not exists idx_document_reconciliations_invoice_org_fk
  on public.document_reconciliations (organization_id, commercial_invoice_document_id);

create index if not exists idx_document_reconciliations_packing_org_fk
  on public.document_reconciliations (organization_id, packing_list_document_id);

create index if not exists idx_inbound_email_attachments_document_org_fk
  on public.inbound_email_attachments (organization_id, document_id);

create index if not exists idx_inbound_email_events_matched_shipment_org_fk
  on public.inbound_email_events (organization_id, matched_shipment_id);

create index if not exists idx_invoice_audit_line_items_created_by_fk
  on public.invoice_audit_line_items (created_by);

create index if not exists idx_shipment_containers_override_by_fk
  on public.shipment_containers (override_by);

create index if not exists idx_shipment_field_corrections_created_by_fk
  on public.shipment_field_corrections (created_by);

create index if not exists idx_shipment_field_corrections_reviewed_by_fk
  on public.shipment_field_corrections (reviewed_by);

create index if not exists idx_shipment_review_events_actor_id_fk
  on public.shipment_review_events (actor_id);

create index if not exists idx_shipment_review_events_document_org_fk
  on public.shipment_review_events (organization_id, document_id);

commit;