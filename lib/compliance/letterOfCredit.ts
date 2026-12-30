export type LetterOfCreditDocument = {
  file_name: string;
  document_type: string;
  processing_status?: string | null;
  extraction_review_status?: string | null;
  extracted_data: Record<string, unknown> | null;
};

export type LetterOfCreditCheck = {
  code: string;
  label: string;
  status: "MATCH" | "CONFLICT" | "REVIEW" | "NOT_ASSESSED";
  message: string;
  creditValue?: string;
  documentValue?: string;
  sourceDocument?: string;
};

export type LetterOfCreditReport = {
  engine: "kyrqen-lc-review-v1";
  status: "NO_CONFLICTS_FOUND" | "CONFLICTS_FOUND" | "REVIEW_REQUIRED";
  checks: LetterOfCreditCheck[];
  summary: {
    matches: number;
    conflicts: number;
    review: number;
    notAssessed: number;
  };
  disclaimer: string;
};

const TAG_PATTERN = /(?:^|\n):([0-9]{2}[A-Z]?):([\s\S]*?)(?=\n:[0-9]{2}[A-Z]?:|$)/g;
const INCOTERMS = ["EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function normalize(value: string): string {
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function numberValue(value: string): number | null {
  const raw = value.trim();
  const negative = /^\\(.*\\)$/.test(raw);
  let cleaned = raw.replace(/[()]/g, "").replace(/[^0-9,.-]/g, "");
  if (!cleaned) return null;

  const comma = cleaned.lastIndexOf(",");
  const dot = cleaned.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    const decimalSeparator = comma > dot ? "," : ".";
    const thousandsSeparator = decimalSeparator === "," ? "." : ",";
    cleaned = cleaned.split(thousandsSeparator).join("");
    if (decimalSeparator === ",") cleaned = cleaned.replace(",", ".");
  } else if (comma >= 0) {
    const decimals = cleaned.length - comma - 1;
    cleaned = decimals > 0 && decimals <= 2
      ? cleaned.replace(",", ".")
      : cleaned.replace(/,/g, "");
  } else if (dot >= 0) {
    const decimals = cleaned.length - dot - 1;
    if (decimals > 2) cleaned = cleaned.replace(/\\./g, "");
  }

  if (!/^-?\\d+(?:\\.\\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned) * (negative ? -1 : 1);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseSwiftDate(value: string): string | null {
  const clean = value.trim();
  if (/^\d{6}$/.test(clean)) {
    const year = Number(clean.slice(0, 2));
    const fullYear = year >= 70 ? 1900 + year : 2000 + year;
    return fullYear + "-" + clean.slice(2, 4) + "-" + clean.slice(4, 6);
  }
  if (/^\d{8}$/.test(clean)) {
    return clean.slice(0, 4) + "-" + clean.slice(4, 6) + "-" + clean.slice(6, 8);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  return null;
}

function validDate(value: string): boolean {
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function getTag(tags: Record<string, string>, base: string): string {
  if (tags[base]) return tags[base];
  const variant = Object.keys(tags).find((key) => key.startsWith(base));
  return variant ? tags[variant] : "";
}

export function parseMt700(message: string): Record<string, string> {
  const tags: Record<string, string> = {};
  TAG_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG_PATTERN.exec(message)) !== null) {
    const tag = match[1];
    const value = match[2].replace(/\r/g, "\n")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (value && !tags[tag]) tags[tag] = value;
  }
  return tags;
}

function getDocumentData(doc: LetterOfCreditDocument): Record<string, unknown> {
  return asRecord(doc.extracted_data);
}

function getSpecific(data: Record<string, unknown>): Record<string, unknown> {
  return asRecord(data.document_specific_fields);
}

function firstValue(data: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = asText(data[key]);
    if (value) return value;
  }
  return "";
}

function addCheck(
  checks: LetterOfCreditCheck[],
  check: LetterOfCreditCheck
): void {
  checks.push(check);
}

function docValue(
  documents: LetterOfCreditDocument[],
  documentTypes: string[],
  keys: string[]
): { value: string; fileName: string } | null {
  for (const doc of documents) {
    if (!documentTypes.includes(doc.document_type)) continue;
    const data = getDocumentData(doc);
    const specific = getSpecific(data);
    const value = firstValue({ ...specific, ...data }, keys);
    if (value) return { value, fileName: doc.file_name };
  }
  return null;
}

function compareText(
  checks: LetterOfCreditCheck[],
  code: string,
  label: string,
  creditValue: string,
  source: { value: string; fileName: string } | null,
  mode: "exact" | "port" = "exact"
): void {
  if (!creditValue || !source) {
    addCheck(checks, {
      code, label, status: "NOT_ASSESSED",
      message: !creditValue
        ? "The relevant MT700 field was not supplied; this check was not performed."
        : "No usable extracted value was found in the approved source documents.",
      ...(creditValue ? { creditValue } : {})
    });
    return;
  }
  const credit = normalize(creditValue);
  const sourceValue = normalize(source.value);
  if (credit === sourceValue || (mode === "port" && credit && sourceValue && (credit.includes(sourceValue) || sourceValue.includes(credit)))) {
    addCheck(checks, {
      code, label, status: "MATCH",
      message: "The normalized values agree.",
      creditValue, documentValue: source.value, sourceDocument: source.fileName
    });
    return;
  }
  if (mode === "port") {
    const creditTokens = new Set(credit.split(" ").filter((token) => token.length > 2));
    const sourceTokens = sourceValue.split(" ").filter((token) => token.length > 2);
    const overlap = sourceTokens.some((token) => creditTokens.has(token));
    addCheck(checks, {
      code, label, status: overlap ? "REVIEW" : "CONFLICT",
      message: overlap
        ? "The names partially overlap but are not equivalent. Verify the exact port and UN/LOCODE against the original documents."
        : "The MT700 and source document show materially different port names. Verify the route against the original documents.",
      creditValue, documentValue: source.value, sourceDocument: source.fileName
    });
    return;
  }
  addCheck(checks, {
    code, label, status: "REVIEW",
    message: "The names differ after normalization. This is a review prompt, not an automatic discrepancy ruling; aliases, trading names and UCP 600 examination context may matter.",
    creditValue, documentValue: source.value, sourceDocument: source.fileName
  });
}

function compareAmount(
  checks: LetterOfCreditCheck[],
  creditField: string,
  invoice: { value: string; fileName: string } | null,
  toleranceField: string
): void {
  const amountMatch = creditField.match(/^([A-Z]{3})([0-9]+(?:[,.][0-9]+)?)$/);
  if (!amountMatch || !invoice) {
    addCheck(checks, {
      code: "INVOICE_AMOUNT",
      label: "Credit amount vs commercial invoice",
      status: "NOT_ASSESSED",
      message: !amountMatch
        ? "MT700 field 32B is missing or could not be parsed."
        : "No invoice total was extracted from an approved commercial invoice.",
      ...(creditField ? { creditValue: creditField } : {})
    });
    return;
  }
  const creditAmount = numberValue(amountMatch[2]);
  const invoiceAmount = numberValue(invoice.value);
  const tolerance = toleranceField.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (creditAmount === null || invoiceAmount === null || creditAmount <= 0) {
    addCheck(checks, {
      code: "INVOICE_AMOUNT", label: "Credit amount vs commercial invoice",
      status: "NOT_ASSESSED", message: "The amount format is not supported for a reliable numeric comparison (credit parsed: " + String(creditAmount) + "; invoice parsed: " + String(invoiceAmount) + ").",
      creditValue: creditField, documentValue: invoice.value, sourceDocument: invoice.fileName
    });
    return;
  }
  const lowerTolerance = tolerance ? Number(tolerance[1]) / 100 : 0;
  const upperTolerance = tolerance ? Number(tolerance[2]) / 100 : 0;
  const minimum = creditAmount * (1 - lowerTolerance);
  const maximum = creditAmount * (1 + upperTolerance);
  const within = invoiceAmount >= minimum - 0.01 && invoiceAmount <= maximum + 0.01;
  addCheck(checks, {
    code: "INVOICE_AMOUNT",
    label: "Credit amount vs commercial invoice",
    status: within ? "MATCH" : "CONFLICT",
    message: within
      ? tolerance
        ? "Invoice amount is within the MT700 field 39A tolerance band."
        : "Invoice amount matches the credit amount."
      : "Invoice amount is outside the credit amount and any stated field 39A tolerance. Confirm the amount, currency and any permitted drawing structure.",
    creditValue: amountMatch[1] + " " + amountMatch[2],
    documentValue: invoice.value,
    sourceDocument: invoice.fileName
  });
}

function checkRequiredDocuments(
  checks: LetterOfCreditCheck[],
  field46A: string,
  documents: LetterOfCreditDocument[]
): void {
  if (!field46A) {
    addCheck(checks, {
      code: "REQUIRED_DOCUMENTS",
      label: "Documents required by the credit",
      status: "NOT_ASSESSED",
      message: "MT700 field 46A was not supplied."
    });
    return;
  }
  const available = new Set(documents.map((doc) => doc.document_type));
  const requirements = [
    { pattern: /COMMERCIAL INVOICE|SIGNED INVOICE/i, type: "commercial_invoice", label: "Commercial invoice" },
    { pattern: /BILL OF LADING|OCEAN B\/L|MARINE B\/L/i, type: "bill_of_lading", label: "Bill of lading" },
    { pattern: /PACKING LIST|PACKING AND WEIGHT LIST/i, type: "packing_list", label: "Packing list" },
    { pattern: /CERTIFICATE OF ORIGIN/i, type: "certificate_of_origin", label: "Certificate of origin" },
    { pattern: /AIR WAYBILL|AIR CONSIGNMENT NOTE/i, type: "air_waybill", label: "Air waybill" },
    { pattern: /INSURANCE POLICY|INSURANCE CERTIFICATE/i, type: "insurance", label: "Insurance document" }
  ];
  const mentioned = requirements.filter((item) => item.pattern.test(field46A));
  if (!mentioned.length) {
    addCheck(checks, {
      code: "REQUIRED_DOCUMENTS",
      label: "Documents required by the credit",
      status: "REVIEW",
      message: "Field 46A contains document requirements that are not covered by the current document-type matcher. Review every requirement manually."
    });
    return;
  }
  const missing = mentioned.filter((item) => !available.has(item.type)).map((item) => item.label);
  addCheck(checks, {
    code: "REQUIRED_DOCUMENTS",
    label: "Documents required by the credit",
    status: missing.length ? "REVIEW" : "MATCH",
    message: missing.length
      ? "The following document types were not found among the linked approved documents: " + missing.join(", ") + ". This is a workspace presence check only; it does not assess originals, copies, signatures, wording or document acceptability."
      : "All document types recognized by the current matcher are present among the linked approved documents. Content and presentation requirements still require manual examination.",
    ...(missing.length ? { documentValue: "Missing: " + missing.join(", ") } : {})
  });
}

function checkLatestShipmentDate(
  checks: LetterOfCreditCheck[],
  latestShipmentRaw: string,
  documents: LetterOfCreditDocument[]
): void {
  const latestShipment = parseSwiftDate(latestShipmentRaw);
  if (!latestShipment || !validDate(latestShipment)) {
    addCheck(checks, {
      code: "LATEST_SHIPMENT_DATE", label: "Latest shipment date",
      status: "NOT_ASSESSED", message: "MT700 field 44C is absent or not a supported date."
    });
    return;
  }
  for (const doc of documents) {
    if (doc.document_type !== "bill_of_lading" && doc.document_type !== "air_waybill") continue;
    const data = getDocumentData(doc);
    const specific = getSpecific(data);
    const raw = firstValue({ ...specific, ...data }, [
      "on_board_date", "date_on_board", "shipment_date", "date_of_shipment", "shipped_on"
    ]);
    const shipped = parseSwiftDate(raw);
    if (!shipped || !validDate(shipped)) continue;
    const late = shipped > latestShipment;
    addCheck(checks, {
      code: "LATEST_SHIPMENT_DATE", label: "Latest shipment date",
      status: late ? "CONFLICT" : "MATCH",
      message: late
        ? "The extracted shipment date is later than the credit's latest shipment date. Verify the date and any valid amendment."
        : "The extracted shipment date is on or before the credit's latest shipment date.",
      creditValue: latestShipment,
      documentValue: shipped,
      sourceDocument: doc.file_name
    });
    return;
  }
  addCheck(checks, {
    code: "LATEST_SHIPMENT_DATE", label: "Latest shipment date",
    status: "NOT_ASSESSED",
    message: "No supported on-board or shipment date was extracted from the linked bill of lading or air waybill. Inspect the original transport document."
  });
}

function checkIncoterm(
  checks: LetterOfCreditCheck[],
  tags: Record<string, string>,
  documents: LetterOfCreditDocument[]
): void {
  const terms = getTag(tags, "45A") + " " + getTag(tags, "47A");
  const creditMatch = terms.match(new RegExp("\\b(" + INCOTERMS.join("|") + ")\\s*(?:20)?20?\\b", "i"))
    ?? terms.match(new RegExp("\\b(" + INCOTERMS.join("|") + ")\\b", "i"));
  const source = docValue(documents, ["commercial_invoice", "bill_of_lading"], ["incoterms", "trade_terms"]);
  if (!creditMatch || !source) {
    addCheck(checks, {
      code: "INCOTERMS", label: "Incoterms reference",
      status: "NOT_ASSESSED",
      message: !creditMatch
        ? "No recognizable Incoterms rule was found in MT700 fields 45A or 47A."
        : "No Incoterms value was extracted from an approved invoice or bill of lading."
    });
    return;
  }
  const creditTerm = creditMatch[1].toUpperCase();
  const sourceTermMatch = source.value.toUpperCase().match(new RegExp("\\b(" + INCOTERMS.join("|") + ")\\b"));
  if (!sourceTermMatch) {
    addCheck(checks, {
      code: "INCOTERMS", label: "Incoterms reference", status: "REVIEW",
      message: "A source trade-terms value exists but could not be normalized to a recognized Incoterms rule.",
      creditValue: creditTerm, documentValue: source.value, sourceDocument: source.fileName
    });
    return;
  }
  const equal = creditTerm === sourceTermMatch[1];
  addCheck(checks, {
    code: "INCOTERMS", label: "Incoterms reference",
    status: equal ? "MATCH" : "REVIEW",
    message: equal
      ? "Recognized Incoterms rules match."
      : "Recognized Incoterms rules differ. Confirm the sales contract, credit wording and any applicable amendments; this is not automatically a bank discrepancy determination.",
    creditValue: creditTerm, documentValue: sourceTermMatch[1], sourceDocument: source.fileName
  });
}

export function reviewLetterOfCredit(
  message: string,
  documents: LetterOfCreditDocument[]
): LetterOfCreditReport {
  const tags = parseMt700(message);
  const checks: LetterOfCreditCheck[] = [];

  const hasRecognizedFields = ["20", "31D", "32B", "41A", "41D", "45A", "46A", "47A", "50", "59"].some((tag) => Boolean(getTag(tags, tag)));
  if (!hasRecognizedFields) {
    throw new Error("No recognizable MT700 fields were found. Paste the tagged message, including fields such as :32B: and :46A:.");
  }

  compareText(checks, "BENEFICIARY", "Beneficiary vs invoice supplier / B/L shipper", getTag(tags, "59"),
    docValue(documents, ["commercial_invoice", "bill_of_lading"], ["supplier_name", "shipper"]), "exact");
  compareText(checks, "APPLICANT", "Applicant vs invoice buyer / B/L consignee", getTag(tags, "50"),
    docValue(documents, ["commercial_invoice", "bill_of_lading"], ["buyer_name", "consignee"]), "exact");

  compareAmount(
    checks,
    getTag(tags, "32B"),
    docValue(documents, ["commercial_invoice"], ["invoice_total", "declared_value"]),
    tags["39A"] ?? ""
  );

  const currency = getTag(tags, "32B").match(/^([A-Z]{3})/i)?.[1]?.toUpperCase() ?? "";
  const invoiceCurrencySource = docValue(documents, ["commercial_invoice"], ["declared_currency"]);
  const invoiceCurrency = invoiceCurrencySource?.value ?? "";
  if (!currency || !invoiceCurrency) {
    addCheck(checks, {
      code: "CURRENCY", label: "Credit currency vs invoice currency",
      status: "NOT_ASSESSED",
      message: !currency ? "MT700 field 32B does not contain a recognizable ISO currency code." : "No invoice currency was extracted from the approved commercial invoice."
    });
  } else {
    const equal = currency === invoiceCurrency.toUpperCase();
    addCheck(checks, {
      code: "CURRENCY", label: "Credit currency vs invoice currency",
      status: equal ? "MATCH" : "CONFLICT",
      message: equal ? "Invoice and credit currencies match." : "Invoice currency differs from MT700 field 32B.",
      creditValue: currency, documentValue: invoiceCurrency, sourceDocument: invoiceCurrencySource?.fileName
    });
  }

  compareText(checks, "PORT_OF_LOADING", "Port of loading vs bill of lading", getTag(tags, "44E"),
    docValue(documents, ["bill_of_lading"], ["origin_port"]), "port");
  compareText(checks, "PORT_OF_DISCHARGE", "Port of discharge vs bill of lading", getTag(tags, "44F"),
    docValue(documents, ["bill_of_lading"], ["destination_port"]), "port");
  checkLatestShipmentDate(checks, getTag(tags, "44C"), documents);
  checkRequiredDocuments(checks, getTag(tags, "46A"), documents);
  checkIncoterm(checks, tags, documents);

  const counts = {
    matches: checks.filter((check) => check.status === "MATCH").length,
    conflicts: checks.filter((check) => check.status === "CONFLICT").length,
    review: checks.filter((check) => check.status === "REVIEW").length,
    notAssessed: checks.filter((check) => check.status === "NOT_ASSESSED").length
  };
  return {
    engine: "kyrqen-lc-review-v1",
    status: counts.conflicts ? "CONFLICTS_FOUND" : (counts.review || counts.notAssessed) ? "REVIEW_REQUIRED" : "NO_CONFLICTS_FOUND",
    checks,
    summary: counts,
    disclaimer: "Decision-support only. This is not a UCP 600 compliance opinion, bank examination, documentary-credit guarantee or legal advice. UCP 600 data need not be identical in every respect; documents must be read in context and must not conflict with the credit. Review every original document, all amendments, conditions and applicable bank requirements with a qualified documentary-credit professional."
  };
}
