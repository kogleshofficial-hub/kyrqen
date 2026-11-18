-- Compute operational risk counts using the database clock, preserving
-- tenant RLS and keeping render-time code pure.

begin;

create or replace function public.kyrqen_dashboard_risk_counts(
  p_organization_ids uuid[]
)
returns table (
  overdue_pending_reviews bigint,
  shipments_missing_incoterms bigint,
  open_cross_document_findings bigint
)
language sql
stable
security invoker
set search_path = ''
as $kyrqen_risk$
  select
    (
      select count(*)
      from public.documents as d
      where d.organization_id = any(coalesce(p_organization_ids, array[]::uuid[]))
        and d.extraction_review_status = 'pending'
        and d.created_at < pg_catalog.now() - interval '24 hours'
    ),
    (
      select count(*)
      from public.shipments as s
      where s.organization_id = any(coalesce(p_organization_ids, array[]::uuid[]))
        and s.incoterms is null
    ),
    (
      select count(*)
      from public.shipment_discrepancies as sd
      where sd.organization_id = any(coalesce(p_organization_ids, array[]::uuid[]))
        and sd.status = 'open'
        and sd.severity in ('critical_review', 'warning')
    );
$kyrqen_risk$;

revoke all on function public.kyrqen_dashboard_risk_counts(uuid[])
  from public, anon;
grant execute on function public.kyrqen_dashboard_risk_counts(uuid[])
  to authenticated;

commit;
