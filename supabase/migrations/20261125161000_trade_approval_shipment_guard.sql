begin;
create or replace function private.guard_shipment_trade_approval()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_changed boolean;
begin
  if tg_op='INSERT' then
    if new.trade_approval_status<>'PENDING' then
      raise exception using errcode='42501',message='A shipment must enter the trade approval workflow in PENDING state.';
    end if;
    return new;
  end if;
  if (new.trade_approval_status is distinct from old.trade_approval_status
      or new.trade_approved_at is distinct from old.trade_approved_at
      or new.trade_approved_by is distinct from old.trade_approved_by
      or new.trade_approval_note is distinct from old.trade_approval_note)
      and current_user not in ('postgres','supabase_admin') then
    raise exception using errcode='42501',message='Trade approval can only be changed through the authorized approval RPC.';
  end if;
  v_changed := row(
    new.reference,new.tracking_number,new.bill_of_lading_number,new.house_bill_of_lading_number,
    new.booking_reference,new.air_waybill_number,new.carrier,new.scac,new.shipper,new.consignee,
    new.notify_party,new.origin_port,new.destination_port,new.origin_unlocode,new.destination_unlocode,
    new.vessel_or_flight_number,new.transport_mode,new.container_numbers,new.gross_weight,new.weight_unit,
    new.net_weight,new.net_weight_unit,new.package_count,new.package_unit,new.measurement_cbm,
    new.cargo_description,new.incoterms,new.freight_payment_terms,new.declared_value,new.declared_currency,
    new.hs_codes,new.country_of_origin,new.customs_required
  ) is distinct from row(
    old.reference,old.tracking_number,old.bill_of_lading_number,old.house_bill_of_lading_number,
    old.booking_reference,old.air_waybill_number,old.carrier,old.scac,old.shipper,old.consignee,
    old.notify_party,old.origin_port,old.destination_port,old.origin_unlocode,old.destination_unlocode,
    old.vessel_or_flight_number,old.transport_mode,old.container_numbers,old.gross_weight,old.weight_unit,
    old.net_weight,old.net_weight_unit,old.package_count,old.package_unit,old.measurement_cbm,
    old.cargo_description,old.incoterms,old.freight_payment_terms,old.declared_value,old.declared_currency,
    old.hs_codes,old.country_of_origin,old.customs_required
  );
  if old.trade_approval_status='APPROVED' and v_changed then
    raise exception using errcode='55000',message='This shipment is trade-approved and export-locked. Revoke trade approval before changing export-bearing fields.';
  end if;
  if new.trade_approval_status='APPROVED' then
    if current_user not in ('postgres','supabase_admin') then
      raise exception using errcode='42501',message='Trade approval can only be assigned through the authorized approval RPC.';
    end if;
    if new.trade_approved_at is null or new.trade_approved_by is null
       or new.trade_approval_note is null or length(btrim(new.trade_approval_note)) not between 3 and 2000 then
      raise exception using errcode='23514',message='Trade approval requires a reviewer, timestamp and decision reason.';
    end if;
    perform private.assert_trade_export_ready(new.organization_id,new.id);
  end if;
  return new;
end;
$function$;
revoke all on function private.guard_shipment_trade_approval() from public,anon,authenticated;
drop trigger if exists shipments_guard_trade_approval on public.shipments;
create trigger shipments_guard_trade_approval before insert or update on public.shipments
for each row execute function private.guard_shipment_trade_approval();
commit;