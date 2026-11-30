begin;

create table if not exists public.document_customs_preflight_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  document_id uuid not null,
  executed_by uuid not null default auth.uid(),
  engine text not null check (engine = 'kyrqen-customs-preflight'),
  engine_version text not null,
  score smallint not null check (score between 0 and 100),
  status text not null check (status in ('HOLD', 'REVIEW', 'READY_FOR_HUMAN_REVIEW')),
  findings jsonb not null default '[]'::jsonb check (jsonb_typeof(findings) = 'array'),
  created_at timestamptz not null default now(),
  constraint document_customs_preflight_runs_document_org_fk
    foreign key (organization_id, document_id)
    references public.documents (organization_id, id)
    on delete restrict
);

create index if not exists idx_document_customs_preflight_org_document_created
  on public.document_customs_preflight_runs (organization_id, document_id, created_at desc);

alter table public.document_customs_preflight_runs enable row level security;
alter table public.document_customs_preflight_runs force row level security;

drop policy if exists "document_customs_preflight_member_read" on public.document_customs_preflight_runs;
create policy "document_customs_preflight_member_read"
  on public.document_customs_preflight_runs
  for select to authenticated
  using (
    private.is_org_member(
      organization_id,
      array['owner','admin','org_admin','ops','senior_operator','junior_clerk','finance','viewer','auditor']::public.organization_role[]
    )
  );

drop policy if exists "document_customs_preflight_operator_insert" on public.document_customs_preflight_runs;
create policy "document_customs_preflight_operator_insert"
  on public.document_customs_preflight_runs
  for insert to authenticated
  with check (
    executed_by = (select auth.uid())
    and private.is_org_member(
      organization_id,
      array['owner','admin','org_admin','ops','senior_operator','junior_clerk']::public.organization_role[]
    )
  );

create or replace function private.prevent_customs_preflight_run_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  raise exception 'Customs preflight runs are immutable; create a new run instead.';
end;
$function$;

drop trigger if exists document_customs_preflight_runs_immutable on public.document_customs_preflight_runs;
create trigger document_customs_preflight_runs_immutable
  before update or delete on public.document_customs_preflight_runs
  for each row execute function private.prevent_customs_preflight_run_mutation();

revoke all on public.document_customs_preflight_runs from anon;
grant select, insert on public.document_customs_preflight_runs to authenticated;

comment on table public.document_customs_preflight_runs is
  'Append-only tenant-scoped snapshots of deterministic customs document-quality checks. Not a customs authority decision or clearance guarantee.';

commit;