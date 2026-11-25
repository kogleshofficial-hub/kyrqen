begin;

create or replace function private.approve_shipment_for_export(p_shipment_id uuid,p_note text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_shipment public.shipments%rowtype;
  v_note text := btrim(coalesce(p_note,''));
begin
  if v_actor is null then raise exception using errcode='42501',message='Authentication required.'; end if;
  if p_shipment_id is null or length(v_note) not between 3 and 2000 then
    raise exception using errcode='22023',message='A shipment and approval reason between 3 and 2000 characters are required.';
  end if;
  select s.* into v_shipment from public.shipments s where s.id=p_shipment_id for update;
  if not found then raise exception using errcode='P0002',message='Shipment not found.'; end if;
  if not private.is_org_member(v_shipment.organization_id,array['owner','admin','ops']::public.organization_role[]) then
    raise exception using errcode='42501',message='Your workspace role cannot approve shipment exports.';
  end if;
  if v_shipment.trade_approval_status='APPROVED' then
    return jsonb_build_object('status','APPROVED','shipment_id',v_shipment.id,'approved_at',v_shipment.trade_approved_at,'already_approved',true);
  end if;
  update public.shipments
     set trade_approval_status='APPROVED',trade_approved_at=now(),trade_approved_by=v_actor,
         trade_approval_note=v_note,updated_by=v_actor
   where organization_id=v_shipment.organization_id and id=v_shipment.id;
  insert into public.shipment_trade_events(organization_id,shipment_id,actor_id,event_type,status_snapshot,note,event_data)
  values(v_shipment.organization_id,v_shipment.id,v_actor,'APPROVED','APPROVED',v_note,
    jsonb_build_object('approved_documents',(select count(*) from public.documents d where d.organization_id=v_shipment.organization_id and d.shipment_id=v_shipment.id),
      'unresolved_critical_findings',0));
  return jsonb_build_object('status','APPROVED','shipment_id',v_shipment.id,'approved_at',now(),'already_approved',false);
end;
$function$;

create or replace function private.revoke_shipment_export_approval(p_shipment_id uuid,p_note text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_shipment public.shipments%rowtype;
  v_note text := btrim(coalesce(p_note,''));
begin
  if v_actor is null then raise exception using errcode='42501',message='Authentication required.'; end if;
  if p_shipment_id is null or length(v_note) not between 3 and 2000 then
    raise exception using errcode='22023',message='A shipment and revocation reason between 3 and 2000 characters are required.';
  end if;
  select s.* into v_shipment from public.shipments s where s.id=p_shipment_id for update;
  if not found then raise exception using errcode='P0002',message='Shipment not found.'; end if;
  if not private.is_org_member(v_shipment.organization_id,array['owner','admin','ops']::public.organization_role[]) then
    raise exception using errcode='42501',message='Your workspace role cannot revoke shipment export approval.';
  end if;
  if v_shipment.trade_approval_status<>'APPROVED' then
    raise exception using errcode='55000',message='This shipment is not currently trade-approved.';
  end if;
  update public.shipments
     set trade_approval_status='REVOKED',trade_approved_at=null,trade_approved_by=null,
         trade_approval_note=v_note,updated_by=v_actor
   where organization_id=v_shipment.organization_id and id=v_shipment.id;
  insert into public.shipment_trade_events(organization_id,shipment_id,actor_id,event_type,status_snapshot,note,event_data)
  values(v_shipment.organization_id,v_shipment.id,v_actor,'REVOKED','REVOKED',v_note,
    jsonb_build_object('previous_approved_at',v_shipment.trade_approved_at));
  return jsonb_build_object('status','REVOKED','shipment_id',v_shipment.id);
end;
$function$;

create or replace function private.record_shipment_export_event(
  p_shipment_id uuid,p_export_format text,p_payload_sha256 text,p_note text
)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_shipment public.shipments%rowtype;
  v_note text := btrim(coalesce(p_note,''));
begin
  if v_actor is null then raise exception using errcode='42501',message='Authentication required.'; end if;
  if p_shipment_id is null or p_export_format not in ('un_cefact_json','csv_manifest','customs_summary')
     or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$'
     or length(v_note) not between 3 and 2000 then
    raise exception using errcode='22023',message='Export event metadata is invalid.';
  end if;
  select s.* into v_shipment from public.shipments s where s.id=p_shipment_id for update;
  if not found then raise exception using errcode='P0002',message='Shipment not found.'; end if;
  if not private.is_org_member(v_shipment.organization_id) then
    raise exception using errcode='42501',message='You do not have access to this shipment.';
  end if;
  if v_shipment.trade_approval_status<>'APPROVED' then
    raise exception using errcode='55000',message='Only a trade-approved shipment can be exported.';
  end if;
  perform private.assert_trade_export_ready(v_shipment.organization_id,v_shipment.id);
  insert into public.shipment_trade_events(
    organization_id,shipment_id,actor_id,event_type,export_format,payload_sha256,status_snapshot,note,event_data
  ) values(
    v_shipment.organization_id,v_shipment.id,v_actor,'EXPORTED',p_export_format,p_payload_sha256,'APPROVED',v_note,
    jsonb_build_object('operational_status',v_shipment.status,'trade_approval_status',v_shipment.trade_approval_status)
  );
  return jsonb_build_object('recorded',true,'event_type','EXPORTED');
end;
$function$;

revoke all on function private.approve_shipment_for_export(uuid,text) from public,anon,authenticated;
revoke all on function private.revoke_shipment_export_approval(uuid,text) from public,anon,authenticated;
revoke all on function private.record_shipment_export_event(uuid,text,text,text) from public,anon,authenticated;
grant execute on function private.approve_shipment_for_export(uuid,text) to authenticated;
grant execute on function private.revoke_shipment_export_approval(uuid,text) to authenticated;
grant execute on function private.record_shipment_export_event(uuid,text,text,text) to authenticated;

create or replace function public.approve_shipment_for_export(p_shipment_id uuid,p_note text)
returns jsonb language sql security invoker set search_path=''
as $function$ select private.approve_shipment_for_export(p_shipment_id,p_note); $function$;
create or replace function public.revoke_shipment_export_approval(p_shipment_id uuid,p_note text)
returns jsonb language sql security invoker set search_path=''
as $function$ select private.revoke_shipment_export_approval(p_shipment_id,p_note); $function$;
create or replace function public.record_shipment_export_event(p_shipment_id uuid,p_export_format text,p_payload_sha256 text,p_note text)
returns jsonb language sql security invoker set search_path=''
as $function$ select private.record_shipment_export_event(p_shipment_id,p_export_format,p_payload_sha256,p_note); $function$;

revoke all on function public.approve_shipment_for_export(uuid,text) from public,anon;
revoke all on function public.revoke_shipment_export_approval(uuid,text) from public,anon;
revoke all on function public.record_shipment_export_event(uuid,text,text,text) from public,anon;
grant execute on function public.approve_shipment_for_export(uuid,text) to authenticated;
grant execute on function public.revoke_shipment_export_approval(uuid,text) to authenticated;
grant execute on function public.record_shipment_export_event(uuid,text,text,text) to authenticated;

commit;
