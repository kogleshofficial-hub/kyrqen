begin;

create table if not exists public.organization_sop_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 120),
  client_field text not null check (client_field in ('shipper', 'consignee')),
  client_value text not null check (length(btrim(client_value)) between 2 and 200),
  rule_type text not null check (rule_type in (
    'required_document_field',
    'document_field_contains',
    'document_type_required',
    'weight_variance_max_percent'
  )),
  target_document_type text,
  target_field text,
  expected_text text,
  max_variance_pct numeric(8,4),
  severity text not null default 'blocking' check (severity in ('blocking', 'warning')),
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_sop_rules_shape_check check (
    (
      rule_type = 'required_document_field'
      and target_document_type is not null
      and target_field is not null
      and expected_text is null
      and max_variance_pct is null
    )
    or
    (
      rule_type = 'document_field_contains'
      and target_document_type is not null
      and target_field is not null
      and expected_text is not null
      and length(btrim(expected_text)) between 1 and 200
      and max_variance_pct is null
    )
    or
    (
      rule_type = 'document_type_required'
      and target_document_type is not null
      and target_field is null
      and expected_text is null
      and max_variance_pct is null
    )
    or
    (
      rule_type = 'weight_variance_max_percent'
      and target_document_type is null
      and target_field is null
      and expected_text is null
      and max_variance_pct is not null
      and max_variance_pct between 0.01 and 25
    )
  )
);

create index if not exists idx_organization_sop_rules_org_client_active
  on public.organization_sop_rules(organization_id, client_field, client_value, active);

create index if not exists idx_organization_sop_rules_org_updated
  on public.organization_sop_rules(organization_id, updated_at desc);

alter table public.organization_sop_rules enable row level security;

drop policy if exists organization_sop_rules_select on public.organization_sop_rules;
create policy organization_sop_rules_select
  on public.organization_sop_rules
  for select to authenticated
  using (private.is_org_member(organization_id));

revoke all on public.organization_sop_rules from public, anon, authenticated;
grant select on public.organization_sop_rules to authenticated;

comment on table public.organization_sop_rules is
  'Tenant-authored deterministic customer SOP checks. These rules do not replace statutory customs rules or legal review.';

commit;
