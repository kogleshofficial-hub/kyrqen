begin;

alter table public.shipments
  add column if not exists trade_approval_status text not null default 'PENDING',
  add column if not exists trade_approved_at timestamptz,
  add column if not exists trade_approved_by uuid references auth.users(id) on delete set null,
  add column if not exists trade_approval_note text;

do $constraints$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.shipments'::regclass and conname='shipments_trade_approval_status_check') then
    alter table public.shipments add constraint shipments_trade_approval_status_check
      check(trade_approval_status in ('PENDING','APPROVED','REVOKED'));
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.shipments'::regclass and conname='shipments_trade_approval_metadata_check') then
    alter table public.shipments add constraint shipments_trade_approval_metadata_check
      check(
        (trade_approval_status='APPROVED' and trade_approved_at is not null and trade_approved_by is not null
          and trade_approval_note is not null and length(btrim(trade_approval_note)) between 3 and 2000)
        or (trade_approval_status<>'APPROVED' and trade_approved_at is null and trade_approved_by is null)
      );
  end if;
end
$constraints$;

create index if not exists idx_shipments_org_trade_approval
  on public.shipments(organization_id,trade_approval_status,updated_at desc);

create table if not exists public.shipment_trade_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check(event_type in ('APPROVED','REVOKED','EXPORTED')),
  export_format text check(export_format is null or export_format in ('un_cefact_json','csv_manifest','customs_summary')),
  payload_sha256 char(64) check(payload_sha256 is null or payload_sha256 ~ '^[0-9a-f]{64}$'),
  status_snapshot text not null check(status_snapshot in ('PENDING','APPROVED','REVOKED')),
  note text not null check(length(note) between 3 and 2000),
  event_data jsonb not null default '{}'::jsonb check(jsonb_typeof(event_data)='object'),
  created_at timestamptz not null default now(),
  constraint shipment_trade_events_shipment_org_fk
    foreign key(organization_id,shipment_id) references public.shipments(organization_id,id) on delete restrict,
  constraint shipment_trade_events_export_shape_check check(
    (event_type='EXPORTED' and export_format is not null and payload_sha256 is not null and status_snapshot='APPROVED')
    or (event_type in ('APPROVED','REVOKED') and export_format is null and payload_sha256 is null)
  )
);

create index if not exists idx_shipment_trade_events_org_shipment_created
  on public.shipment_trade_events(organization_id,shipment_id,created_at desc);

alter table public.shipment_trade_events enable row level security;
drop policy if exists shipment_trade_events_select on public.shipment_trade_events;
create policy shipment_trade_events_select on public.shipment_trade_events
  for select to authenticated using(private.is_org_member(organization_id));
revoke all on public.shipment_trade_events from public,anon,authenticated;
grant select on public.shipment_trade_events to authenticated;

create or replace function private.assert_trade_export_ready(p_organization_id uuid,p_shipment_id uuid)
returns void language plpgsql security invoker set search_path=''
as $function$
declare
  v_total integer;
  v_unapproved integer;
  v_critical integer;
  v_pending integer;
begin
  select count(*),
         count(*) filter(where d.processing_status<>'processed' or d.extraction_review_status<>'approved'
           or d.approved_at is null or d.approved_by is null)
    into v_total,v_unapproved
    from public.documents d
   where d.organization_id=p_organization_id and d.shipment_id=p_shipment_id;
  if v_total=0 then
    raise exception using errcode='55000',message='At least one source document must be linked before trade export approval.';
  end if;
  if v_unapproved>0 then
    raise exception using errcode='55000',message='Every linked source document must be processed and human-approved before trade export approval.';
  end if;

  select count(*) into v_critical
    from public.shipment_discrepancies f
   where f.organization_id=p_organization_id and f.shipment_id=p_shipment_id
     and lower(f.severity)='critical' and f.status='open';
  if v_critical>0 then
    raise exception using errcode='55000',message='Trade export approval is blocked while unresolved critical findings exist.';
  end if;

  select count(*) into v_pending
    from public.shipment_field_corrections c
   where c.organization_id=p_organization_id and c.shipment_id=p_shipment_id and c.status='pending';
  if v_pending>0 then
    raise exception using errcode='55000',message='Trade export approval is blocked while field corrections await a human decision.';
  end if;
end;
$function$;

revoke all on function private.assert_trade_export_ready(uuid,uuid) from public,anon,authenticated;

comment on column public.shipments.trade_approval_status is
  'Trade-export approval state (PENDING/APPROVED/REVOKED), separate from operational shipments.status.';
comment on table public.shipment_trade_events is
  'Append-only approval and export audit log. Exported payloads are identified by SHA-256; payload files are not stored in this table.';

commit;
