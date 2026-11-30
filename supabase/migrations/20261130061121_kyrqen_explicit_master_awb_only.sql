-- Validate only the explicitly extracted Master AWB.
-- Legacy generic air_waybill_number values may contain House AWB references.
-- The function definition is transformed in-place so all existing tenant,
-- role, idempotency, ISO 6346 and atomic approval safeguards remain unchanged.

do $migration$
declare
  v_definition text;
  v_legacy text := $legacy$
  if v_master_awb_raw is null then
    v_master_awb_raw := case
      when coalesce(
        v_document.extracted_data #>> '{document_specific_fields,air_waybill_number}',
        ''
      ) ~ '^[0-9]{3}[[:space:]-]?[0-9]{4}[[:space:]-]?[0-9]{4}$'
      then v_document.extracted_data #>> '{document_specific_fields,air_waybill_number}'
      else null
    end;
  end if;

$legacy$;
  v_safe text := $safe$
  -- Do not infer a Master AWB from the legacy generic air_waybill_number
  -- field. It may contain a forwarder-issued House AWB.
$safe$;
begin
  v_definition := pg_get_functiondef(
    'private.approve_shipment_draft_impl(uuid,text)'::regprocedure
  );

  if position(v_legacy in v_definition) = 0 then
    raise exception 'Expected legacy generic AWB fallback was not found; refusing to rewrite the approval function.';
  end if;

  v_definition := replace(v_definition, v_legacy, v_safe);
  execute v_definition;
end;
$migration$;
