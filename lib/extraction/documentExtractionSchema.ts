import { z } from "zod";

export const FreightDocumentTypeSchema = z.enum([
  "bill_of_lading",
  "commercial_invoice",
  "consignment_note",
  "packing_list",
  "customs_declaration",
  "other",
  "unknown"
]);

export const DocumentClassificationSourceSchema = z.enum([
  "document_heading",
  "file_name",
  "unclassified",
  "ai_model"
]);

export const InvoiceKindSchema = z.enum(["commercial", "proforma"]);
export const ConsignmentNoteKindSchema = z.enum([
  "cmr",
  "air_waybill",
  "road_waybill",
  "courier_waybill",
  "other"
]);

export const InvoiceLineItemSchema = z.object({
  description: z.string().trim().min(1).max(1000),
  hs_code: z.string().trim().max(24).nullable(),
  quantity: z.number().finite().nonnegative().nullable(),
  quantity_unit: z.string().trim().max(40).nullable(),
  unit_price: z.number().finite().nonnegative().nullable(),
  line_total: z.number().finite().nonnegative().nullable(),
  currency: z.string().trim().max(12).nullable()
}).strict();

export const ReviewFlagSchema = z.object({
  code: z.string().trim().min(1).max(100),
  field: z.string().trim().min(1).max(100),
  severity: z.enum(["warning", "review"]),
  message: z.string().trim().min(1).max(1000)
}).strict();

/**
 * Canonical JSONB extraction contract stored on public.documents.extracted_data.
 * Legacy columns and keys are retained for the shipment approval RPC. New
 * document-specific detail remains in JSONB until an operator approves it.
 */
export const ShipmentExtractionSchema = z.object({
  document_type: FreightDocumentTypeSchema,
  classification_source: DocumentClassificationSourceSchema,
  shipment_reference: z.string().nullable(),
  bill_of_lading_number: z.string().nullable(),
  house_bill_of_lading_number: z.string().nullable(),
  invoice_number: z.string().nullable(),
  invoice_kind: InvoiceKindSchema.nullable(),
  consignment_note_kind: ConsignmentNoteKindSchema.nullable(),
  tracking_reference: z.string().nullable(),
  booking_reference: z.string().nullable(),
  tracking_number: z.string().nullable(),
  carrier: z.string().nullable(),
  scac: z.string().nullable(),
  vessel_or_flight_number: z.string().nullable(),
  shipper: z.string().nullable(),
  consignee: z.string().nullable(),
  notify_party: z.string().nullable(),
  origin: z.string().nullable(),
  destination: z.string().nullable(),
  origin_port: z.string().nullable(),
  destination_port: z.string().nullable(),
  origin_unlocode: z.string().nullable(),
  destination_unlocode: z.string().nullable(),
  container_numbers: z.array(z.string().trim().min(1).max(32)).max(100),
  gross_weight: z.number().nullable(),
  weight_unit: z.string().nullable(),
  net_weight: z.number().nullable(),
  net_weight_unit: z.string().nullable(),
  package_count: z.number().nullable(),
  package_unit: z.string().nullable(),
  measurement_cbm: z.number().nullable(),
  incoterms: z.string().nullable(),
  trade_terms: z.string().nullable(),
  freight_payment_terms: z.enum(["prepaid", "collect", "third_party"]).nullable(),
  declared_value: z.number().nullable(),
  declared_currency: z.string().nullable(),
  total_value: z.number().nullable(),
  currency: z.string().nullable(),
  hs_codes: z.array(z.string()).max(100),
  cargo_description: z.string().nullable(),
  line_items: z.array(InvoiceLineItemSchema).max(250),
  low_confidence_fields: z.array(z.string().trim().min(1).max(100)).max(100),
  review_flags: z.array(ReviewFlagSchema).max(200)
}).strict();

export type ShipmentExtraction = z.infer<typeof ShipmentExtractionSchema>;
export type InvoiceLineItem = z.infer<typeof InvoiceLineItemSchema>;
export type ExtractionReviewFlag = z.infer<typeof ReviewFlagSchema>;
export type FreightDocumentType = z.infer<typeof FreightDocumentTypeSchema>;
