alter type public.organization_role add value if not exists 'org_admin' after 'admin';
alter type public.organization_role add value if not exists 'senior_operator' after 'ops';
alter type public.organization_role add value if not exists 'junior_clerk' after 'senior_operator';
alter type public.organization_role add value if not exists 'auditor' after 'viewer';
