-- Restore the authenticated update privilege required for document finalization.
-- RLS remains enabled. The existing documents_update policy is still the
-- authoritative organization and role boundary for every updated row.

grant update on table public.documents to authenticated;
