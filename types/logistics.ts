export const LOGISTICS_DOCUMENT_TYPES = [
  "bill_of_lading",
  "commercial_invoice",
  "packing_list",
  "customs_declaration",
  "consignment_note",
  "delivery_order",
  "air_waybill",
  "other",
  "unknown"
] as const;

export type LogisticsDocumentType = (typeof LOGISTICS_DOCUMENT_TYPES)[number];
export type CoreLogisticsDocumentType = Exclude<LogisticsDocumentType, "other" | "unknown">;
export type LogisticsTransportMode = "sea" | "road" | "air" | "rail" | "unknown";
export type LogisticsWeightUnit = "kg" | "lb" | "mt" | "ton";
export type FreightPaymentTerms = "prepaid" | "collect" | "third_party";

export interface LogisticsGoodsItem {
  description: string;
  quantity: number | null;
  unit: string | null;
  hs_code: string | null;
  country_of_origin: string | null;
}

/**
 * Evidence attached to every normalized field. Confidence is a heuristic,
 * not a calibrated probability. A null source snippet means the value needs
 * direct verification against the original document.
 */
export interface LogisticsFieldEvidence<T = unknown> {
  value: T;
  confidence: number | null;
  confidence_basis: string | null;
  source_snippet: string | null;
  source_line: string | null;
  matched_label: string | null;
  line_number: number | null;
  method: string | null;
  source: string | null;
}

export interface UniversalFreightExtraction {
  document_type: LogisticsDocumentType;
  classification_source: "document_heading" | "file_name" | "unclassified" | "ai_model";
  primary_reference_number: string | null;
  transport_mode: LogisticsTransportMode;
  shipment_reference: string | null;
  invoice_number: string | null;
  bill_of_lading_number: string | null;
  house_bill_of_lading_number: string | null;
  air_waybill_number: string | null;
  booking_reference: string | null;
  tracking_number: string | null;
  vehicle_registration: string | null;
  driver_name: string | null;
  carrier: string | null;
  scac: string | null;
  vessel_or_flight_number: string | null;
  shipper: string | null;
  consignee: string | null;
  notify_party: string | null;
  origin_port: string | null;
  destination_port: string | null;
  origin_unlocode: string | null;
  destination_unlocode: string | null;
  container_numbers: string[];
  gross_weight: number | null;
  gross_weight_kg: number | null;
  weight_unit: LogisticsWeightUnit | null;
  net_weight: number | null;
  net_weight_kg: number | null;
  net_weight_unit: LogisticsWeightUnit | null;
  package_count: number | null;
  package_unit: string | null;
  measurement_cbm: number | null;
  incoterms: string | null;
  trade_terms: string | null;
  freight_payment_terms: FreightPaymentTerms | null;
  declared_value: number | null;
  declared_currency: string | null;
  hs_codes: string[];
  cargo_description: string | null;
  country_of_origin: string | null;
  goods_items: LogisticsGoodsItem[];
}

export type LogisticsEvidenceMap = Partial<{
  [K in keyof UniversalFreightExtraction]: LogisticsFieldEvidence<UniversalFreightExtraction[K]>;
}>;
