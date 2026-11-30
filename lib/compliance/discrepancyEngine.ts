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

function normalizedTokens(value: string): string[] {
  return [...new Set(normalizedEntity(value)?.split(" ").filter(Boolean) ?? [])].sort();
}

function levenshteinDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  let current = new Array<number>(right.length + 1).fill(0);

  for (let row = 1; row <= left.length; row += 1) {
    current[0] = row;
    for (let column = 1; column <= right.length; column += 1) {
      const substitutionCost = left[row - 1] === right[column - 1] ? 0 : 1;
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + substitutionCost
      );
    }
    for (let column = 0; column <= right.length; column += 1) {
      previous[column] = current[column];
    }
    current = new Array<number>(right.length + 1).fill(0);
  }

  return previous[right.length];
}

function entitySimilarity(left: string, right: string): number {
  const normalizedLeft = normalizedEntity(left) ?? "";
  const normalizedRight = normalizedEntity(right) ?? "";
  if (!normalizedLeft || !normalizedRight) return 0;
  if (normalizedLeft === normalizedRight) return 1;

  const maxLength = Math.max(normalizedLeft.length, normalizedRight.length);
  const editScore = maxLength === 0
    ? 1
    : 1 - levenshteinDistance(normalizedLeft, normalizedRight) / maxLength;
  const leftTokens = normalizedTokens(normalizedLeft);
  const rightTokens = normalizedTokens(normalizedRight);
  const sharedTokens = leftTokens.filter((token) => rightTokens.includes(token)).length;
  const tokenDice = leftTokens.length + rightTokens.length === 0
    ? 0
    : (2 * sharedTokens) / (leftTokens.length + rightTokens.length);

  return Math.max(0, Math.min(1, Math.max(editScore, tokenDice)));
}

const WEIGHT_TO_KG: Readonly<Record<string, number>> = Object.freeze({
  kg: 1,
  kgs: 1,
  kilogram: 1,
  kilograms: 1,
  lb: 0.45359237,
  lbs: 0.45359237,
  pound: 0.45359237,
  pounds: 0.45359237,
  mt: 1000,
  tonne: 1000,
  tonnes: 1000,
  ton: 907.18474,
  tons: 907.18474
});

function weightInKg(value: unknown, unit: unknown): number | null {
  const amount = numericValue(value);
  if (amount === null || typeof unit !== "string") return null;
  const normalizedUnit = unit.trim().toLowerCase().replace(/[.\s]/g, "");
  const multiplier = WEIGHT_TO_KG[normalizedUnit];
  if (multiplier === undefined) return null;
  return amount * multiplier;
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

function normalizedCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return normalized || null;
}

function normalizedCodeSet(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(normalizedCode).filter((item): item is string => Boolean(item)))].sort();
}

function incotermCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.toUpperCase().match(/\\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\\b/)?.[1] ?? null;
}

function isDifferentSet(left: string[], right: string[]): boolean {
  return left.length !== right.length || left.some((value, index) => value !== right[index]);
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
    const gross = weightInKg(data.gross_weight, data.weight_unit);
    const net = weightInKg(data.net_weight, data.net_weight_unit ?? data.weight_unit);

    if (gross !== null && net !== null && net > gross) {
      findings.push({
        rule_code: "NET_WEIGHT_EXCEEDS_GROSS",
        field_key: "net_weight",
        severity: "critical_review",
        title: "Net weight exceeds gross weight",
        description: "The extracted net weight is greater than the extracted gross weight. Verify the source units, decimal separators and values before approving this shipment.",
        observed_values: {
          gross_weight_kg: Number(gross.toFixed(3)),
          net_weight_kg: Number(net.toFixed(3)),
          original_gross_weight: data.gross_weight,
          original_net_weight: data.net_weight,
          gross_weight_unit: data.weight_unit ?? null,
          net_weight_unit: data.net_weight_unit ?? data.weight_unit ?? null
        },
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
    ]],
    ["bill_of_lading", "commercial_invoice", [
      { key: "package_count", title: "Bill-of-lading-to-invoice package-count variance", unit: "packages" }
    ]]
  ];

  for (const [leftType, rightType, fields] of comparePairs) {
    if (!documentTypes.has(leftType) || !documentTypes.has(rightType)) continue;
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);

    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        if (leftType === "bill_of_lading" && rightType === "packing_list"
            && multiPackingListScope.has(leftDoc.id)) continue;
        const leftData = leftDoc.extracted_data ?? {};
        const rightData = rightDoc.extracted_data ?? {};

        for (const field of fields) {
          const isWeight = field.key.endsWith("weight");
          const leftUnitValue = field.key === "net_weight"
            ? leftData.net_weight_unit ?? leftData.weight_unit
            : leftData.weight_unit;
          const rightUnitValue = field.key === "net_weight"
            ? rightData.net_weight_unit ?? rightData.weight_unit
            : rightData.weight_unit;
          const leftValue = isWeight
            ? weightInKg(leftData[field.key], leftUnitValue)
            : numericValue(leftData[field.key]);
          const rightValue = isWeight
            ? weightInKg(rightData[field.key], rightUnitValue)
            : numericValue(rightData[field.key]);
          if (leftValue === null || rightValue === null) continue;

          const variance = relativeVariancePercent(leftValue, rightValue);
          const absoluteDifference = Math.abs(leftValue - rightValue);
          const exceedsTolerance = isWeight
            ? absoluteDifference > 5 || variance > tolerancePercent
            : field.key === "package_count"
              ? leftValue !== rightValue
              : variance > tolerancePercent;
          if (!exceedsTolerance) continue;

          const leftUnit = isWeight ? "kg (normalized)"
            : field.key === "measurement_cbm" ? "CBM"
              : field.unit;
          const rightUnit = isWeight ? "kg (normalized)"
            : field.key === "measurement_cbm" ? "CBM"
              : field.unit;

          findings.push(makePairFinding(
            isWeight ? "CROSS_DOCUMENT_WEIGHT_VARIANCE" : "CROSS_DOCUMENT_NUMERIC_VARIANCE",
            field.key,
            field.title,
            field.key,
            leftDoc,
            rightDoc,
            { value: Number(leftValue.toFixed(3)), unit: leftUnit, source_value: leftData[field.key], source_unit: leftUnitValue ?? null },
            { value: Number(rightValue.toFixed(3)), unit: rightUnit, source_value: rightData[field.key], source_unit: rightUnitValue ?? null },
            "warning",
            isWeight
              ? `${field.title} differs by ${absoluteDifference.toFixed(2)} kg (${variance.toFixed(2)}%). Flagged because the difference exceeds 5 kg or ${tolerancePercent.toFixed(2)}%. Confirm both source documents and units.`
              : `${field.title} is ${variance.toFixed(2)}%, above the configured ${tolerancePercent.toFixed(2)}% review tolerance. Confirm both source documents and their units.`
          ));
        }
      }
    }
  }

  const identityPairs: Array<[string, string, string, string]> = [
    ["bill_of_lading", "commercial_invoice", "shipper", "Shipper name differs between the Bill of Lading and Commercial Invoice."],
    ["bill_of_lading", "commercial_invoice", "consignee", "Consignee name differs between the Bill of Lading and Commercial Invoice."],
    ["bill_of_lading", "packing_list", "shipper", "Shipper name differs between the Bill of Lading and Packing List."],
    ["bill_of_lading", "packing_list", "consignee", "Consignee name differs between the Bill of Lading and Packing List."],
    ["bill_of_lading", "consignment_note", "shipper", "Shipper name differs between the Bill of Lading and Consignment Note."],
    ["bill_of_lading", "consignment_note", "consignee", "Consignee name differs between the Bill of Lading and Consignment Note."],
    ["commercial_invoice", "consignment_note", "shipper", "Seller / shipper name differs between the Commercial Invoice and Consignment Note."],
    ["commercial_invoice", "consignment_note", "consignee", "Buyer / consignee name differs between the Commercial Invoice and Consignment Note."]
  ];

  for (const [leftType, rightType, fieldKey, description] of identityPairs) {
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);

    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        const leftValue = leftDoc.extracted_data?.[fieldKey];
        const rightValue = rightDoc.extracted_data?.[fieldKey];
        if (typeof leftValue !== "string" || typeof rightValue !== "string") continue;
        const similarity = entitySimilarity(leftValue, rightValue);
        if (similarity >= 0.85) continue;

        const finding = makePairFinding(
          "CROSS_DOCUMENT_PARTY_MISMATCH",
          fieldKey,
          `${fieldKey === "shipper" ? "Shipper" : "Consignee"} mismatch`,
          fieldKey,
          leftDoc,
          rightDoc,
          leftValue,
          rightValue,
          "warning",
          description + ` Name similarity is ${(similarity * 100).toFixed(1)}%, below the 85% review threshold. Review legal entity names, suffixes, addresses and registration identifiers; this check does not resolve corporate aliases.`
        );
        finding.observed_values.similarity_score = Number(similarity.toFixed(4));
        findings.push(finding);
      }
    }
  }

  const billOfLadingDocs = validDocuments.filter((doc) => doc.document_type === "bill_of_lading");
  const invoiceDocs = validDocuments.filter((doc) => doc.document_type === "commercial_invoice");
  const packingListDocs = validDocuments.filter((doc) => doc.document_type === "packing_list");
  const multiPackingListScope = new Map<string, "aggregated" | "overlap" | "union_mismatch">();

  // Multiple packing lists are treated as split-shipment partitions only when
  // every list has an explicit, non-empty container set. Their container sets
  // must be pairwise disjoint and their union must exactly match the B/L set.
  // Otherwise the engine flags scope ambiguity instead of summing potentially
  // duplicated copies or comparing a split list with a whole-shipment total.
  for (const billDoc of billOfLadingDocs) {
    if (packingListDocs.length < 2) continue;
    const billContainers = normalizedCodeSet(billDoc.extracted_data?.container_numbers);
    const listSets = packingListDocs.map((doc) => normalizedCodeSet(doc.extracted_data?.container_numbers));
    if (!billContainers.length || listSets.some((set) => !set.length)) continue;

    const seenContainers = new Set<string>();
    let overlap = false;
    for (const set of listSets) {
      for (const container of set) {
        if (seenContainers.has(container)) overlap = true;
        seenContainers.add(container);
      }
    }

    if (overlap) {
      multiPackingListScope.set(billDoc.id, "overlap");
      findings.push({
        rule_code: "SPLIT_PACKING_LIST_CONTAINER_OVERLAP",
        field_key: "container_numbers",
        severity: "warning",
        title: "Packing-list container scopes overlap",
        description: "Multiple packing lists repeat one or more container identifiers. Kyrqen will not add their weights, package counts or CBM because doing so could double-count the same cargo. Confirm whether the files are duplicate revisions or distinct split-shipment partitions.",
        observed_values: {
          bill_of_lading_containers: billContainers,
          packing_list_container_sets: Object.fromEntries(packingListDocs.map((doc, index) => [doc.id, listSets[index]]))
        },
        source_document_ids: [billDoc.id, ...packingListDocs.map((doc) => doc.id)]
      });
      continue;
    }

    const union = [...seenContainers].sort();
    if (isDifferentSet(billContainers, union)) {
      multiPackingListScope.set(billDoc.id, "union_mismatch");
      findings.push({
        rule_code: "SPLIT_PACKING_LIST_CONTAINER_AGGREGATE_MISMATCH",
        field_key: "container_numbers",
        severity: "warning",
        title: "Split packing-list containers do not reconcile to the B/L",
        description: "The packing lists contain disjoint container sets, but their combined set does not exactly match the Bill of Lading container list. Kyrqen will not aggregate weights or packages across an incomplete or over-broad scope.",
        observed_values: {
          bill_of_lading_containers: billContainers,
          packing_list_container_union: union
        },
        source_document_ids: [billDoc.id, ...packingListDocs.map((doc) => doc.id)]
      });
      continue;
    }

    multiPackingListScope.set(billDoc.id, "aggregated");

    const aggregateFields: Array<{ key: string; title: string; unit: string; weight: boolean }> = [
      { key: "gross_weight", title: "Split gross-weight aggregate", unit: "kg", weight: true },
      { key: "net_weight", title: "Split net-weight aggregate", unit: "kg", weight: true },
      { key: "package_count", title: "Split package-count aggregate", unit: "packages", weight: false },
      { key: "measurement_cbm", title: "Split CBM aggregate", unit: "CBM", weight: false }
    ];

    for (const field of aggregateFields) {
      const billData = billDoc.extracted_data ?? {};
      const billUnit = field.key === "net_weight"
        ? billData.net_weight_unit ?? billData.weight_unit
        : billData.weight_unit;
      const billValue = field.weight
        ? weightInKg(billData[field.key], billUnit)
        : numericValue(billData[field.key]);
      const listValues = packingListDocs.map((doc) => {
        const data = doc.extracted_data ?? {};
        const unit = field.key === "net_weight"
          ? data.net_weight_unit ?? data.weight_unit
          : data.weight_unit;
        return field.weight ? weightInKg(data[field.key], unit) : numericValue(data[field.key]);
      });

      if (billValue === null || listValues.some((value) => value === null)) continue;
      const total = listValues.reduce<number>((sum, value) => sum + (value ?? 0), 0);
      const variance = relativeVariancePercent(billValue, total);
      const absoluteDifference = Math.abs(billValue - total);
      const exceedsTolerance = field.key === "package_count"
        ? billValue !== total
        : field.weight
          ? absoluteDifference > 5 || variance > tolerancePercent
          : variance > tolerancePercent;
      if (!exceedsTolerance) continue;

      findings.push({
        rule_code: "SPLIT_SHIPMENT_AGGREGATE_VARIANCE",
        field_key: field.key,
        severity: "warning",
        title: field.title + " differs from the Bill of Lading",
        description: field.weight
          ? "The sum across non-overlapping packing-list container partitions differs from the Bill of Lading by " + absoluteDifference.toFixed(2) + " kg (" + variance.toFixed(2) + "%). Confirm the document scope, split allocation and units."
          : field.key === "package_count"
            ? "The sum of package counts across non-overlapping packing-list container partitions does not equal the Bill of Lading package count. Confirm whether package units and split scopes match."
            : "The sum of CBM across non-overlapping packing-list container partitions differs from the Bill of Lading by " + variance.toFixed(2) + "%. Confirm the document scope and volume units.",
        observed_values: {
          bill_of_lading: { value: Number(billValue.toFixed(3)), unit: field.unit },
          packing_list_aggregate: { value: Number(total.toFixed(3)), unit: field.unit },
          partition_values: Object.fromEntries(packingListDocs.map((doc, index) => [doc.id, listValues[index]])),
          container_union: union
        },
        source_document_ids: [billDoc.id, ...packingListDocs.map((doc) => doc.id)]
      });
    }
  }

  for (const billDoc of billOfLadingDocs) {
    const billTerms = String(billDoc.extracted_data?.freight_payment_terms ?? "").toLowerCase();
    if (!["collect", "freight collect"].includes(billTerms)) continue;

    for (const invoiceDoc of invoiceDocs) {
      const incoterm = String(
        invoiceDoc.extracted_data?.incoterms
        ?? invoiceDoc.extracted_data?.trade_terms
        ?? ""
      ).toUpperCase().match(/\b(CIF|CFR)\b/)?.[1];
      if (!incoterm) continue;

      const finding = makePairFinding(
        "INCOTERM_FREIGHT_TERM_CONFLICT",
        "freight_payment_terms",
        "Incoterm / freight-payment conflict",
        "commercial_terms",
        invoiceDoc,
        billDoc,
        { incoterm },
        { freight_payment_terms: billDoc.extracted_data?.freight_payment_terms },
        "warning",
        `The Commercial Invoice states ${incoterm} while the Bill of Lading states freight collect. Verify the carrier contract, freight payment status and commercial terms before approval.`
      );
      findings.push(finding);
    }
  }

  // Container-list comparison is separate from numeric comparisons. When
  // multiple packing lists were classified as partitions above, their aggregate
  // scope signal replaces a misleading whole-B/L versus part-list comparison.
  const containerPairs: Array<[string, string]> = [
    ["bill_of_lading", "packing_list"],
    ["bill_of_lading", "consignment_note"],
    ["bill_of_lading", "air_waybill"],
    ["commercial_invoice", "packing_list"]
  ];
  for (const [leftType, rightType] of containerPairs) {
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);
    for (const leftDoc of leftDocs) {
      if (leftType === "bill_of_lading" && rightType === "packing_list"
          && multiPackingListScope.has(leftDoc.id)) continue;
      for (const rightDoc of rightDocs) {
        const leftSet = normalizedCodeSet(leftDoc.extracted_data?.container_numbers);
        const rightSet = normalizedCodeSet(rightDoc.extracted_data?.container_numbers);
        if (!leftSet.length || !rightSet.length || !isDifferentSet(leftSet, rightSet)) continue;
        findings.push(makePairFinding(
          "CROSS_DOCUMENT_CONTAINER_SET_MISMATCH",
          "container_numbers",
          "Container identifiers differ across documents",
          "container_numbers",
          leftDoc,
          rightDoc,
          leftSet,
          rightSet,
          "warning",
          "The normalized container identifier sets differ between these documents. Confirm whether the files cover the same shipment scope, a split shipment or a revised container allocation."
        ));
      }
    }
  }

  // Compare route codes when both documents provide them. If either code is
  // absent, compare normalized port names only when both names are present.
  const routePairs: Array<[string, string]> = [
    ["bill_of_lading", "commercial_invoice"],
    ["bill_of_lading", "packing_list"],
    ["bill_of_lading", "consignment_note"],
    ["bill_of_lading", "air_waybill"],
    ["commercial_invoice", "packing_list"]
  ];
  for (const [leftType, rightType] of routePairs) {
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);
    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        for (const direction of ["origin", "destination"] as const) {
          const codeKey = direction + "_unlocode";
          const nameKey = direction + "_port";
          const leftData = leftDoc.extracted_data ?? {};
          const rightData = rightDoc.extracted_data ?? {};
          const leftCode = normalizedCode(leftData[codeKey]);
          const rightCode = normalizedCode(rightData[codeKey]);
          const leftName = normalizedEntity(leftData[nameKey]);
          const rightName = normalizedEntity(rightData[nameKey]);
          const comparingCodes = Boolean(leftCode && rightCode);
          const leftValue = comparingCodes ? leftCode : leftName;
          const rightValue = comparingCodes ? rightCode : rightName;
          if (!leftValue || !rightValue || leftValue === rightValue) continue;
          findings.push(makePairFinding(
            comparingCodes ? "CROSS_DOCUMENT_UNLOCODE_MISMATCH" : "CROSS_DOCUMENT_PORT_NAME_MISMATCH",
            codeKey,
            direction === "origin" ? "Origin location differs across documents" : "Destination location differs across documents",
            codeKey,
            leftDoc,
            rightDoc,
            { code: leftCode, port: leftData[nameKey] ?? null },
            { code: rightCode, port: rightData[nameKey] ?? null },
            "warning",
            comparingCodes
              ? "The UN/LOCODE values differ across these source documents. Verify the location identifiers and the corresponding printed port names."
              : "The port names differ across these source documents. Name normalization is not an authoritative place-identity lookup; verify the printed port and any UN/LOCODE."
          ));
        }
      }
    }
  }

  // Commercial terms are compared as Incoterm codes; named places remain
  // separately visible so CIF Singapore and CIF Port Klang are not collapsed.
  const termPairs: Array<[string, string]> = [
    ["commercial_invoice", "bill_of_lading"],
    ["commercial_invoice", "packing_list"],
    ["commercial_invoice", "consignment_note"],
    ["commercial_invoice", "air_waybill"]
  ];
  for (const [leftType, rightType] of termPairs) {
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);
    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        const leftData = leftDoc.extracted_data ?? {};
        const rightData = rightDoc.extracted_data ?? {};
        const leftTerms = leftData.trade_terms ?? leftData.incoterms;
        const rightTerms = rightData.trade_terms ?? rightData.incoterms;
        const leftCode = incotermCode(leftTerms);
        const rightCode = incotermCode(rightTerms);
        if (!leftCode || !rightCode || leftCode === rightCode) continue;
        findings.push(makePairFinding(
          "CROSS_DOCUMENT_INCOTERM_MISMATCH",
          "incoterms",
          "Incoterm codes differ across documents",
          "incoterms",
          leftDoc,
          rightDoc,
          leftTerms,
          rightTerms,
          "warning",
          "The extracted Incoterm codes differ across these documents. Verify the contractual rule, named place and edition against the original commercial terms."
        ));
      }
    }
  }

  // HS-code set comparisons are review signals only. They do not classify the
  // goods or validate destination-country tariff extensions.
  const hsPairs: Array<[string, string]> = [
    ["commercial_invoice", "packing_list"],
    ["commercial_invoice", "customs_declaration"],
    ["packing_list", "customs_declaration"]
  ];
  for (const [leftType, rightType] of hsPairs) {
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);
    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        const leftData = leftDoc.extracted_data ?? {};
        const rightData = rightDoc.extracted_data ?? {};
        const leftCodes = normalizedCodeSet(leftData.hs_codes);
        const rightCodes = normalizedCodeSet(rightData.hs_codes);
        if (!leftCodes.length || !rightCodes.length || !isDifferentSet(leftCodes, rightCodes)) continue;
        findings.push(makePairFinding(
          "CROSS_DOCUMENT_HS_CODE_SET_MISMATCH",
          "hs_codes",
          "HS-code sets differ across documents",
          "hs_codes",
          leftDoc,
          rightDoc,
          leftCodes,
          rightCodes,
          "warning",
          "The extracted HS-code sets differ across these documents. Compare item-level descriptions and source declarations; matching or differing codes do not establish customs classification or legal tariff treatment."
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
