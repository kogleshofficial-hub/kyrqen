-- Grant only the extraction-edit columns needed by authenticated workspace users.
-- Shipment links and approval state remain writable only through the approval RPC.
-- Existing row-level security policies continue to scope workspace access.

revoke update on table public.documents from authenticated;

revoke update (
  document_type,
  processing_status,
  extracted_data,
  field_evidence,
  missing_fields,
  processing_error
) on table public.documents from authenticated;

grant update (
  document_type,
  processing_status,
  extracted_data,
  field_evidence,
  missing_fields,
  processing_error
) on table public.documents to authenticated;
