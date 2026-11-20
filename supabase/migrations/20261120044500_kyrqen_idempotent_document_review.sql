-- Make repeated same-decision review submissions safe.
-- A repeated approval/rejection should report the existing result instead of
-- turning a successful first submission into a misleading error on a double tap.

begin;

do $migration$
declare
  v_definition text;
  v_old text := E'  if v_document.extraction_review_status <> \'pending\' then\n    raise exception using errcode = \'55000\', message = \'This document has already been reviewed.\';\n  end if;';
  v_new text := E'  if v_document.extraction_review_status <> \'pending\' then\n    if p_decision = \'approve\'\n       and v_document.extraction_review_status = \'approved\'\n       and v_document.shipment_id is not null then\n      return pg_catalog.jsonb_build_object(\n        \'decision\', \'approved\',\n        \'document_id\', v_document.id,\n        \'shipment_id\', v_document.shipment_id,\n        \'already_reviewed\', true\n      );\n    elsif p_decision = \'reject\'\n       and v_document.extraction_review_status = \'rejected\'\n       and v_document.shipment_id is null then\n      return pg_catalog.jsonb_build_object(\n        \'decision\', \'rejected\',\n        \'document_id\', v_document.id,\n        \'shipment_id\', null,\n        \'already_reviewed\', true\n      );\n    end if;\n\n    raise exception using errcode = \'55000\', message = \'This document has already been reviewed with a different decision.\';\n  end if;';
begin
  select pg_catalog.pg_get_functiondef(
    'public.review_kyrqen_document(uuid,text)'::regprocedure
  ) into v_definition;

  if v_definition is null then
    raise exception 'Required review function is missing.';
  end if;

  if pg_catalog.position(v_old in v_definition) = 0 then
    if pg_catalog.position('already_reviewed' in v_definition) > 0 then
      return;
    end if;
    raise exception 'Expected review-state guard was not found; migration stopped without changing the function.';
  end if;

  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  execute v_definition;
end
$migration$;

alter function public.review_kyrqen_document(uuid, text) security definer;
alter function public.review_kyrqen_document(uuid, text) set search_path = '';

revoke all on function public.review_kyrqen_document(uuid, text) from public, anon;
grant execute on function public.review_kyrqen_document(uuid, text) to authenticated;

commit;
