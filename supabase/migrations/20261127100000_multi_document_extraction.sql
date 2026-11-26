-- Multi-document extraction support.
-- Existing documents.extracted_data JSONB already stores invoice_number, total_value,
-- currency, line_items and review_flags; no additional document columns are required.
-- This enum addition maps CMR, AWB, road waybills and courier waybills to one
-- canonical consignment_note type while preserving existing document records.

alter type public.document_type
  add value if not exists 'consignment_note' after 'commercial_invoice';

comment on column public.documents.extracted_data is
  'Versioned structured extraction payload. In addition to legacy shipment fields, the JSON may contain tracking_reference, invoice_number, invoice_kind, consignment_note_kind, origin, destination, total_value, currency, line_items, low_confidence_fields and review_flags. Values remain pending until the authorized human-review RPC approves the source document.';
