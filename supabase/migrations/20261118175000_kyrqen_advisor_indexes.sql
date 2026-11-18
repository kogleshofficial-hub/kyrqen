-- Add the missing FK lookup indexes flagged by Supabase Advisors and remove
-- one exact duplicate review-queue index. No rows are modified.

begin;

drop index if exists public.idx_documents_org_review_created;

create index if not exists idx_documents_approved_by
  on public.documents (approved_by)
  where approved_by is not null;

create index if not exists idx_shipment_discrepancies_created_by
  on public.shipment_discrepancies (created_by)
  where created_by is not null;

create index if not exists idx_shipment_discrepancies_resolved_by
  on public.shipment_discrepancies (resolved_by)
  where resolved_by is not null;

commit;
