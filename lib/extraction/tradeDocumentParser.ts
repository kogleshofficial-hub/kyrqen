export type TradeDocumentEvidence = {
  source_line: string;
  matched_label: string;
  line_number: number;
  method: "explicit_label" | "document_heading" | "file_name";
};

export const DOCUMENT_SPECIFIC_FIELD_KEYS = [
  "document_subtype",
  "invoice_number", "invoice_date", "due_date", "payment_terms",
  "subtotal_amount", "tax_amount", "tax_rate", "invoice_total", "amount_paid",
  "credit_note_number", "credit_note_date", "original_invoice_number", "credit_reason", "credited_total",
  "purchase_order_number", "order_date", "expected_delivery_date", "supplier_name", "buyer_name",
  "consignment_note_number", "delivery_order_number", "delivery_date", "pickup_address", "delivery_address",
  "vehicle_registration", "driver_name", "air_waybill_number", "master_air_waybill_number", "house_air_waybill_number", "flight_number",
  "certificate_number", "origin_country", "manufacturer_name", "issuing_authority",
  "arrival_notice_number", "estimated_arrival_date", "booking_confirmation_number",
  "shipping_instruction_reference", "proof_of_delivery_reference", "received_by"
] as const;

export type DocumentSpecificFieldKey = typeof DOCUMENT_SPECIFIC_FIELD_KEYS[number];
export type DocumentSpecificFields = Record<DocumentSpecificFieldKey, string | null>;

const FIELD_LABELS: Partial<Record<DocumentSpecificFieldKey, readonly string[]>> = {
  invoice_number: ["Invoice Number", "Invoice No", "Tax Invoice Number", "Tax Invoice No", "Invoice #", "Document Number", "Tax Invoice ID", "Invoice Serial Number", "No Invois", "Nombor Invois"],
  invoice_date: ["Invoice Date", "Date of Invoice", "Issue Date", "Date Issued", "Tarikh Invois", "Tarikh Invoice"],
  due_date: ["Due Date", "Payment Due Date", "Due By", "Tarikh Akhir Bayaran"],
  payment_terms: ["Payment Terms", "Terms of Payment", "Terma Pembayaran", "Syarat Pembayaran"],
  subtotal_amount: ["Subtotal", "Sub Total", "Net Amount", "Amount Before Tax", "Jumlah Kecil"],
  tax_amount: ["Total Tax", "Tax Amount", "VAT Amount", "GST Amount", "SST Amount", "Sales Tax Amount", "Total SST", "SST Total", "Jumlah SST", "Jumlah Cukai"],
  tax_rate: ["Tax Rate", "VAT Rate", "GST Rate", "SST Rate", "Kadar SST", "Kadar Cukai"],
  invoice_total: ["Invoice Total", "Total Invoice Value", "Grand Total", "Total Amount Due", "Total Payable", "Amount Due", "Total Invoice Amount", "Total Including SST", "Total Incl SST", "Grand Total Including Tax", "Amount Payable", "Jumlah Invois", "Jumlah Keseluruhan"],
  amount_paid: ["Amount Paid", "Paid Amount"],
  credit_note_number: ["Credit Note Number", "Credit Note No", "Credit Memo Number", "Credit Memo No"],
  credit_note_date: ["Credit Note Date", "Date of Credit Note"],
  original_invoice_number: ["Original Invoice Number", "Original Invoice No", "Reference Invoice Number", "Invoice Reference", "Applies To Invoice"],
  credit_reason: ["Reason for Credit", "Credit Reason", "Reason for Issuing Credit"],
  credited_total: ["Total Credit", "Credit Amount", "Total Credited", "Amount Credited"],
  purchase_order_number: ["Purchase Order Number", "Purchase Order No", "PO Number", "PO No", "PO #"],
  order_date: ["Order Date", "PO Date", "Date of Order"],
  expected_delivery_date: ["Expected Delivery Date", "Delivery Due Date", "Required Delivery Date"],
  supplier_name: ["Supplier Name", "Supplier", "Vendor Name", "Vendor", "Seller", "Exporter", "Exporter Name", "Seller Name", "Sold By", "Nama Pembekal", "Pengeksport"],
  buyer_name: ["Buyer Name", "Buyer", "Customer Name", "Customer", "Sold To", "Bill To", "Bill To Name", "Importer Name", "Importing Company", "Nama Pembeli", "Pengimport"],
  consignment_note_number: ["Consignment Note Number", "Consignment Note No", "Consignment Number", "Consignment No", "CN Number", "CN No", "CN Ref", "CN Reference", "CMR Number", "CMR No", "Consignment Note Ref", "Consignment Reference", "Consignment Ref", "Consignment ID", "Docket Number", "Nombor Nota Konsainan", "No Nota Konsainan", "Nombor Konsainan"],
  delivery_order_number: ["Delivery Order Number", "Delivery Order No", "D/O Number", "D/O No", "DO Number", "DO No", "Delivery Order Ref"],
  delivery_date: ["Delivery Date", "Delivered On", "Date of Delivery", "Tarikh Penghantaran"],
  pickup_address: ["Pickup Address", "Collection Address", "Place of Collection", "From Address", "Pickup Location", "Collection Point", "Pick Up From", "Alamat Pengambilan", "Alamat Kutipan"],
  delivery_address: ["Delivery Address", "Place of Delivery", "Deliver To", "Ship To", "Ship To Address", "Consignee Address", "Delivery Location", "Alamat Penghantaran"],
  vehicle_registration: ["Vehicle Registration", "Registration Number", "Vehicle Reg No", "Truck Registration", "Vehicle Registration No", "Registration No", "Vehicle Number", "Nombor Pendaftaran Kenderaan"],
  driver_name: ["Driver Name", "Driver", "Driver's Name"],
  air_waybill_number: ["Air Waybill Number", "Air Waybill No", "AWB Number", "AWB No", "Airway Bill Number"],
  master_air_waybill_number: ["Master Air Waybill Number", "Master Air Waybill No", "MAWB Number", "MAWB No"],
  house_air_waybill_number: ["House Air Waybill Number", "House Air Waybill No", "HAWB Number", "HAWB No"],
  flight_number: ["Flight Number", "Flight No", "Flight/Voyage"],
  certificate_number: ["Certificate Number", "Certificate No", "CO Number", "C/O Number"],
  origin_country: ["Country of Origin", "Origin Country", "Country of Manufacture"],
  manufacturer_name: ["Manufacturer Name", "Manufacturer", "Made By"],
  issuing_authority: ["Issuing Authority", "Issued By", "Chamber of Commerce"],
  arrival_notice_number: ["Arrival Notice Number", "Arrival Notice No", "Arrival Reference", "Arrival Ref"],
  estimated_arrival_date: ["Estimated Arrival Date", "ETA", "Expected Arrival"],
  booking_confirmation_number: ["Booking Confirmation Number", "Booking Confirmation No"],
  shipping_instruction_reference: ["Shipping Instruction Number", "Shipping Instruction Ref", "SI Number", "SI No"],
  proof_of_delivery_reference: ["Proof of Delivery Number", "POD Number", "POD No"],
  received_by: ["Received By", "Received For"]
};

const SUBTYPE_PATTERNS: Array<[string, RegExp]> = [
  ["credit_note", /\b(?:CREDIT NOTE|CREDIT MEMO)\b/i],
  ["purchase_order", /\bPURCHASE ORDER\b/i],
  ["proforma_invoice", /\bPROFORMA INVOICE\b/i],
  ["certificate_of_origin", /\bCERTIFICATE OF ORIGIN\b/i],
  ["arrival_notice", /\bARRIVAL NOTICE\b/i],
  ["booking_confirmation", /\bBOOKING CONFIRMATION\b/i],
  ["shipping_instruction", /\bSHIPPING INSTRUCTIONS?\b/i],
  ["proof_of_delivery", /\b(?:PROOF OF DELIVERY|DELIVERY RECEIPT)\b/i]
];

function normalizeLabel(value: string): string {
  return value.toUpperCase().replace(/[：]/g, ":").replace(/[\s:.,;#]+/g, " ").trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

function cleanValue(value: string): string | null {
  const cleaned = value.replace(/\s+/g, " ").trim().replace(/^[\s:;,#|.–—-]+|[\s;,#|]+$/g, "");
  if (!cleaned || cleaned.length > 1000) return null;
  if (/^(?:n\/?a|not available|not provided|unknown|tba|tbd|none|nil|sample|example)$/i.test(cleaned)) return null;
  return cleaned;
}

export function parseTradeDocumentFields(text: string, fileName = ""): {
  document_specific_fields: DocumentSpecificFields;
  fieldEvidence: Record<string, TradeDocumentEvidence>;
} {
  const lines = text.replace(/\r/g, "\n").replace(/\u0000/g, "").split("\n")
    .map((line) => line.replace(/[\t\u00a0]+/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const fields = Object.fromEntries(DOCUMENT_SPECIFIC_FIELD_KEYS.map((key) => [key, null])) as DocumentSpecificFields;
  const evidence: Record<string, TradeDocumentEvidence> = {};

  for (const [field, aliases] of Object.entries(FIELD_LABELS) as Array<[DocumentSpecificFieldKey, readonly string[]]>) {
    const aliasSet = new Set(aliases.map(normalizeLabel));
    const aliasPattern = aliases.map(escapeRegex).sort((a, b) => b.length - a.length).join("|");
    const inlinePattern = new RegExp("^\\s*(" + aliasPattern + ")\\s*(?::|=|#|：|–|—)\\s*(.*?)\\s*$", "i");

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const inline = line.match(inlinePattern);
      if (inline) {
        const value = cleanValue(inline[2]);
        if (value) {
          fields[field] = value;
          evidence[field] = {
            source_line: line.slice(0, 500),
            matched_label: inline[1],
            line_number: index + 1,
            method: "explicit_label"
          };
          break;
        }
      }

      const exactLabel = normalizeLabel(line);
      if (!aliasSet.has(exactLabel)) continue;

      for (let next = index + 1; next < Math.min(lines.length, index + 3); next += 1) {
        const candidate = lines[next];
        if (Object.values(FIELD_LABELS).some((known) => known.some((label) => normalizeLabel(label) === normalizeLabel(candidate)))) break;
        const value = cleanValue(candidate);
        if (!value) continue;
        fields[field] = value;
        evidence[field] = {
          source_line: candidate.slice(0, 500),
          matched_label: line,
          line_number: next + 1,
          method: "explicit_label"
        };
        break;
      }
      if (fields[field]) break;
    }
  }

  const subtypeMatch = lines.slice(0, 18).map((line, index) => ({
    line,
    index,
    subtype: SUBTYPE_PATTERNS.find(([, pattern]) => pattern.test(line))
  })).find((item) => item.subtype);

  if (subtypeMatch?.subtype) {
    fields.document_subtype = subtypeMatch.subtype[0];
    evidence.document_subtype = {
      source_line: subtypeMatch.line.slice(0, 500),
      matched_label: subtypeMatch.subtype[1].source,
      line_number: subtypeMatch.index + 1,
      method: "document_heading"
    };
  } else {
    const normalizedName = fileName.toLowerCase().replace(/[_-]+/g, " ");
    const filenameSubtype = SUBTYPE_PATTERNS.find(([, pattern]) => pattern.test(normalizedName));
    if (filenameSubtype) {
      fields.document_subtype = filenameSubtype[0];
      evidence.document_subtype = {
        source_line: fileName.slice(0, 500),
        matched_label: "file name",
        line_number: 0,
        method: "file_name"
      };
    }
  }

  return { document_specific_fields: fields, fieldEvidence: evidence };
}
