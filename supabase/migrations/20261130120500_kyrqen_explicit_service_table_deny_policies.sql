begin;

drop policy if exists public_demo_rate_limits_no_client_access on public.public_demo_rate_limits;
create policy public_demo_rate_limits_no_client_access
on public.public_demo_rate_limits
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists organization_usage_reservations_no_client_access on public.organization_usage_reservations;
create policy organization_usage_reservations_no_client_access
on public.organization_usage_reservations
for all
to anon, authenticated
using (false)
with check (false);

commit;
