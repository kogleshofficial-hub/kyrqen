begin;
create or replace function private.guard_documents_on_approved_shipment()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_org uuid; v_shipment uuid;
begin
  if tg_op='DELETE' then v_org:=old.organization_id; v_shipment:=old.shipment_id;
  else v_org:=new.organization_id; v_shipment:=new.shipment_id; end if;
  if v_shipment is not null and exists(
    select 1 from public.shipments s where s.organization_id=v_org and s.id=v_shipment and s.trade_approval_status='APPROVED'
  ) then
    raise exception using errcode='55000',message='A trade-approved shipment is export-locked. Revoke approval before adding, changing or deleting source documents.';
  end if;
  if tg_op='UPDATE' and old.shipment_id is not null and old.shipment_id is distinct from new.shipment_id
     and exists(select 1 from public.shipments s where s.organization_id=old.organization_id and s.id=old.shipment_id and s.trade_approval_status='APPROVED') then
    raise exception using errcode='55000',message='A source document cannot be detached from a trade-approved shipment.';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;
revoke all on function private.guard_documents_on_approved_shipment() from public,anon,authenticated;
drop trigger if exists documents_guard_approved_shipment on public.documents;
create trigger documents_guard_approved_shipment before insert or update or delete on public.documents
for each row execute function private.guard_documents_on_approved_shipment();

create or replace function private.guard_critical_findings_on_approved_shipment()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  if new.status='open' and lower(new.severity)='critical' and exists(
    select 1 from public.shipments s where s.organization_id=new.organization_id and s.id=new.shipment_id and s.trade_approval_status='APPROVED'
  ) then raise exception using errcode='55000',message='Revoke trade approval before opening a critical finding on this shipment.'; end if;
  return new;
end;
$function$;
revoke all on function private.guard_critical_findings_on_approved_shipment() from public,anon,authenticated;
drop trigger if exists shipment_discrepancies_guard_approved_shipment on public.shipment_discrepancies;
create trigger shipment_discrepancies_guard_approved_shipment before insert or update on public.shipment_discrepancies
for each row execute function private.guard_critical_findings_on_approved_shipment();

create or replace function private.guard_corrections_on_approved_shipment()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  if exists(select 1 from public.shipments s where s.organization_id=new.organization_id and s.id=new.shipment_id and s.trade_approval_status='APPROVED') then
    raise exception using errcode='55000',message='Revoke trade approval before proposing or modifying a field correction.';
  end if;
  return new;
end;
$function$;
revoke all on function private.guard_corrections_on_approved_shipment() from public,anon,authenticated;
drop trigger if exists shipment_field_corrections_guard_approved_shipment on public.shipment_field_corrections;
create trigger shipment_field_corrections_guard_approved_shipment before insert or update on public.shipment_field_corrections
for each row execute function private.guard_corrections_on_approved_shipment();

create or replace function private.guard_shipment_trade_event_mutation()
returns trigger language plpgsql set search_path=''
as $function$
begin
  raise exception using errcode='55000',message='Shipment trade events are append-only and cannot be changed or deleted.';
end;
$function$;
revoke all on function private.guard_shipment_trade_event_mutation() from public,anon,authenticated;
drop trigger if exists shipment_trade_events_immutable on public.shipment_trade_events;
create trigger shipment_trade_events_immutable before update or delete on public.shipment_trade_events
for each row execute function private.guard_shipment_trade_event_mutation();
commit;