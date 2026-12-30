-- Complete the organization role enum used by later policy and RPC migrations.
-- Kept early in version order so a fresh database defines every value before
-- subsequent policy files cast role arrays. IF NOT EXISTS also upgrades databases
-- where the original core migration has already been applied.

begin;
alter type public.organization_role add value if not exists 'org_admin';
alter type public.organization_role add value if not exists 'senior_operator';
alter type public.organization_role add value if not exists 'junior_clerk';
alter type public.organization_role add value if not exists 'auditor';
alter type public.organization_role add value if not exists 'compliance_auditor';
commit;
