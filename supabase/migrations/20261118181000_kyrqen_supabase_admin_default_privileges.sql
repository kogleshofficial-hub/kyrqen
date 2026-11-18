-- Also harden objects created by Supabase's schema-owner role. On hosted
-- projects, migrations can create public objects as supabase_admin rather
-- than postgres. Keep service_role access but remove Data API role defaults.

begin;

alter default privileges for role supabase_admin in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role supabase_admin in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role supabase_admin in schema public
  revoke execute on functions from public, anon, authenticated;

commit;
