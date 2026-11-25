begin;

alter function public.propose_shipment_field_correction(uuid, text, jsonb, text)
  set schema private;

alter function public.decide_shipment_field_correction(uuid, text, text)
  set schema private;

alter function public.resolve_shipment_discrepancy(uuid, text, text)
  set schema private;

revoke all on function private.propose_shipment_field_correction(uuid, text, jsonb, text) from public, anon, authenticated;
revoke all on function private.decide_shipment_field_correction(uuid, text, text) from public, anon, authenticated;
revoke all on function private.resolve_shipment_discrepancy(uuid, text, text) from public, anon, authenticated;

grant execute on function private.propose_shipment_field_correction(uuid, text, jsonb, text) to authenticated;
grant execute on function private.decide_shipment_field_correction(uuid, text, text) to authenticated;
grant execute on function private.resolve_shipment_discrepancy(uuid, text, text) to authenticated;

create or replace function public.propose_shipment_field_correction(
  p_document_id uuid,
  p_field_key text,
  p_proposed_value jsonb,
  p_note text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.propose_shipment_field_correction(
    p_document_id,
    p_field_key,
    p_proposed_value,
    p_note
  );
$function$;

create or replace function public.decide_shipment_field_correction(
  p_correction_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.decide_shipment_field_correction(
    p_correction_id,
    p_decision,
    p_note
  );
$function$;

create or replace function public.resolve_shipment_discrepancy(
  p_discrepancy_id uuid,
  p_resolution text,
  p_note text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.resolve_shipment_discrepancy(
    p_discrepancy_id,
    p_resolution,
    p_note
  );
$function$;

revoke all on function public.propose_shipment_field_correction(uuid, text, jsonb, text) from public, anon;
revoke all on function public.decide_shipment_field_correction(uuid, text, text) from public, anon;
revoke all on function public.resolve_shipment_discrepancy(uuid, text, text) from public, anon;

grant execute on function public.propose_shipment_field_correction(uuid, text, jsonb, text) to authenticated;
grant execute on function public.decide_shipment_field_correction(uuid, text, text) to authenticated;
grant execute on function public.resolve_shipment_discrepancy(uuid, text, text) to authenticated;

commit;