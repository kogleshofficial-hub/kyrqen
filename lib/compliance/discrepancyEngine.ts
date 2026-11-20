export type DiscrepancySeverity = "critical_review" | "warning" | "advisory";

export type DiscrepancyDocument = {
  id: string;
  document_type: string;
  extracted_data: Record<string, unknown> | null;
};

export type ShipmentDiscrepancy = {
  rule_code: string;
  field_key: string;
  severity: DiscrepancySeverity;
  title: string;
  description: string;
  observed_values: Record<string, unknown>;
  source_document_ids: string[];
};

function numericValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizedEntity(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  return normalized || null;
}

function labelForDocument(type: string): string {
  const labels: Record<string, string> = {
    bill_of_lading: "Bill of Lading",
    commercial_invoice: "Commercial Invoice",
    packing_list: "Packing List",
    customs_declaration: "Customs Declaration"
  };
  return labels[type] ?? type.replaceAll("_", " ");
}

function relativeVariancePercent(left: number, right: number): number {
  const denominator = Math.max(Math.abs(left), Math.abs(right));
  return denominator === 0 ? 0 : Math.abs(left - right) / denominator * 100;
}

function makePairFinding(
  ruleCode: string,
  fieldKey: string,
  title: string,
  label: string,
  leftDoc: DiscrepancyDocument,
  rightDoc: DiscrepancyDocument,
  leftValue: unknown,
  rightValue: unknown,
  severity: DiscrepancySeverity,
  detail: string
): ShipmentDiscrepancy {
  return {
    rule_code: ruleCode,
    field_key: fieldKey,
    severity,
    title,
    description: detail,
    observed_values: {
      [labelForDocument(leftDoc.document_type)]: leftValue,
      [labelForDocument(rightDoc.document_type)]: rightValue
    },
    source_document_ids: [leftDoc.id, rightDoc.id]
  };
}

/**
 * Compares only values actually present in extracted document data.
 * A variance is an operational review signal, not a legal customs decision.
 */
export function runShipmentDiscrepancyAudit(
  documents: DiscrepancyDocument[],
  tolerancePercent = 0.5
): ShipmentDiscrepancy[] {
  const findings: ShipmentDiscrepancy[] = [];
  const validDocuments = documents.filter((doc) => doc.extracted_data && typeof doc.extracted_data === "object");

  for (const doc of validDocuments) {
    const data = doc.extracted_data ?? {};
    const gross = numericValue(data.gross_weight);
    const net = numericValue(data.net_weight);

    if (gross !== null && net !== null && net > gross) {
      findings.push({
        rule_code: "NET_WEIGHT_EXCEEDS_GROSS",
        field_key: "net_weight",
        severity: "critical_review",
        title: "Net weight exceeds gross weight",
        description: "The extracted net weight is greater than the extracted gross weight. Verify the source units, decimal separators and values before approving this shipment.",
        observed_values: { gross_weight: gross, net_weight: net, weight_unit: data.weight_unit ?? null },
        source_document_ids: [doc.id]
      });
    }
  }

  const documentTypes = new Set(validDocuments.map((doc) => doc.document_type));
  const comparePairs: Array<[string, string, Array<{
    key: string;
    title: string;
    unit: string;
  }>]> = [
    ["bill_of_lading", "packing_list", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" },
      { key: "measurement_cbm", title: "Measurement variance", unit: "CBM" }
    ]],
    ["commercial_invoice", "packing_list", [
      { key: "package_count", title: "Invoice-to-packing-list package-count variance", unit: "packages" }
    ]]
  ];

  for (const [leftType, rightType, fields] of comparePairs) {
    if (!documentTypes.has(leftType) || !documentTypes.has(rightType)) continue;
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);

    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        const leftData = leftDoc.extracted_data ?? {};
        const rightData = rightDoc.extracted_data ?? {};

        for (const field of fields) {
          const leftValue = numericValue(leftData[field.key]);
          const rightValue = numericValue(rightData[field.key]);
          if (leftValue === null || rightValue === null) continue;

          const variance = relativeVariancePercent(leftValue, rightValue);
          if (variance <= tolerancePercent) continue;

          const leftUnit = field.key.endsWith("weight") ? leftData.weight_unit ?? "unit not stated"
            : field.key === "measurement_cbm" ? "CBM"
              : field.unit;
          const rightUnit = field.key.endsWith("weight") ? rightData.weight_unit ?? "unit not stated"
            : field.key === "measurement_cbm" ? "CBM"
              : field.unit;

          findings.push(makePairFinding(
            "CROSS_DOCUMENT_NUMERIC_VARIANCE",
            field.key,
            field.title,
            field.key,
            leftDoc,
            rightDoc,
            { value: leftValue, unit: leftUnit },
            { value: rightValue, unit: rightUnit },
            "warning",
            `${field.title} is ${variance.toFixed(2)}%, above the configured ${tolerancePercent.toFixed(2)}% review tolerance. Confirm both source documents and their units.`
          ));
        }
      }
    }
  }

  const identityPairs: Array<[string, string, string, string]> = [
    ["bill_of_lading", "commercial_invoice", "shipper", "Shipper name differs between the Bill of Lading and Commercial Invoice."],
    ["bill_of_lading", "commercial_invoice", "consignee", "Consignee name differs between the Bill of Lading and Commercial Invoice."],
    ["bill_of_lading", "packing_list", "shipper", "Shipper name differs between the Bill of Lading and Packing List."],
    ["bill_of_lading", "packing_list", "consignee", "Consignee name differs between the Bill of Lading and Packing List."]
  ];

  for (const [leftType, rightType, fieldKey, description] of identityPairs) {
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);

    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        const leftValue = leftDoc.extracted_data?.[fieldKey];
        const rightValue = rightDoc.extracted_data?.[fieldKey];
        const leftNormalized = normalizedEntity(leftValue);
        const rightNormalized = normalizedEntity(rightValue);
        if (!leftNormalized || !rightNormalized || leftNormalized === rightNormalized) continue;

        findings.push(makePairFinding(
          "CROSS_DOCUMENT_PARTY_MISMATCH",
          fieldKey,
          `${fieldKey === "shipper" ? "Shipper" : "Consignee"} mismatch`,
          fieldKey,
          leftDoc,
          rightDoc,
          leftValue,
          rightValue,
          "warning",
          description + " Review legal entity names, suffixes, addresses and registration identifiers; this basic check does not resolve corporate aliases."
        ));
      }
    }
  }

  const containerPairs = [
    ["bill_of_lading", "packing_list"] as const
  ];

  for (const [leftType, rightType] of containerPairs) {
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);

    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        const leftContainers = Array.isArray(leftDoc.extracted_data?.container_numbers)
          ? [...new Set((leftDoc.extracted_data?.container_numbers as unknown[])
              .filter((value): value is string => typeof value === "string")
              .map((value) => value.replace(/[\\s-]/g, "").toUpperCase()))].sort()
          : [];
        const rightContainers = Array.isArray(rightDoc.extracted_data?.container_numbers)
          ? [...new Set((rightDoc.extracted_data?.container_numbers as unknown[])
              .filter((value): value is string => typeof value === "string")
              .map((value) => value.replace(/[\\s-]/g, "").toUpperCase()))].sort()
          : [];

        if (!leftContainers.length || !rightContainers.length) continue;
        if (leftContainers.join("|") === rightContainers.join("|")) continue;

        findings.push(makePairFinding(
          "CROSS_DOCUMENT_CONTAINER_MISMATCH",
          "container_numbers",
          "Container identifier mismatch",
          "container_numbers",
          leftDoc,
          rightDoc,
          leftContainers,
          rightContainers,
          "critical_review",
          "The Bill of Lading and Packing List contain different container identifier sets. Verify every printed identifier against the source documents before operational or customs use."
        ));
      }
    }
  }

  const seen = new Set<string>();
  return findings.filter((finding) => {
    const key = `${finding.rule_code}:${finding.field_key}:${[...finding.source_document_ids].sort().join(":")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
