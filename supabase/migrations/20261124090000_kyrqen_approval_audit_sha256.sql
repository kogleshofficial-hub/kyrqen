-- Capture the immutable source document fingerprint in review and edit audit events.
-- This supplements the existing SHA-256 document fingerprint; it is not a hash-chained ledger.

begin;

do $approval_audit_sha$
declare
  v_definition text;
  v_old text := $old$
    pg_catalog.jsonb_build_object(
      'decision', 'approve',
      'shipment_id', v_shipment_id,
      'document_type', v_document.document_type
    )
$old$;
  v_new text := $new$
    pg_catalog.jsonb_build_object(
      'decision', 'approve',
      'shipment_id', v_shipment_id,
      'document_type', v_document.document_type,
      'document_sha256', v_document.sha256
    )
$new$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.review_kyrqen_document(uuid,text)'::regprocedure
  ) into v_definition;

  if v_definition is null then
    raise exception 'Required review function is missing.';
  end if;

  if pg_catalog.strpos(v_definition, v_old) > 0 then
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  elsif pg_catalog.strpos(v_definition, '''document_sha256'', v_document.sha256') = 0 then
    raise exception 'Approval audit metadata did not match the expected function definition.';
  end if;

  execute v_definition;
end
$approval_audit_sha$;

do $draft_audit_sha$
declare
  v_definition text;
  v_old text := $old$
    pg_catalog.jsonb_build_object(
      'document_type', p_document_type,
      'missing_field_count', pg_catalog.cardinality(coalesce(p_missing_fields, array[]::text[]))
    )
$old$;
  v_new text := $new$
    pg_catalog.jsonb_build_object(
      'document_type', p_document_type,
      'missing_field_count', pg_catalog.cardinality(coalesce(p_missing_fields, array[]::text[])),
      'document_sha256', v_document.sha256
    )
$new$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.update_kyrqen_document_draft(uuid,text,jsonb,jsonb,text[])'::regprocedure
  ) into v_definition;

  if v_definition is null then
    raise exception 'Required document draft update function is missing.';
  end if;

  if pg_catalog.strpos(v_definition, v_old) > 0 then
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  elsif pg_catalog.strpos(v_definition, '''document_sha256'', v_document.sha256') = 0 then
    raise exception 'Draft audit metadata did not match the expected function definition.';
  end if;

  execute v_definition;
end
$draft_audit_sha$;

commit;
