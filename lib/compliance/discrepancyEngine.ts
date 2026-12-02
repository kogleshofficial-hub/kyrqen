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

  const isCreditNote = (data: Record<string, unknown>): boolean => {
    const specific = data.document_specific_fields;
    return !!specific && typeof specific === "object" && !Array.isArray(specific)
      && (specific as Record<string, unknown>).document_subtype === "credit_note";
  };
  const readCurrency = (data: Record<string, unknown>): string | null => {
    const value = data.declared_currency;
    return typeof value === "string" && /^[A-Z]{3}$/i.test(value.trim())
      ? value.trim().toUpperCase()
      : null;
  };
  const readIncoterm = (data: Record<string, unknown>): string | null => {
    const candidate = typeof data.incoterms === "string"
      ? data.incoterms
      : typeof data.trade_terms === "string" ? data.trade_terms : "";
    return candidate.toUpperCase().match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/)?.[1] ?? null;
  };
  const strongReferenceKeys = [
    "bill_of_lading_number",
    "house_bill_of_lading_number",
    "booking_reference",
    "shipment_reference",
    "tracking_number",
    "air_waybill_number",
    "master_air_waybill_number",
    "house_air_waybill_number"
  ] as const;
  const referenceValue = (value: unknown): string | null => typeof value === "string"
    ? value.normalize("NFKC").replace(/[^a-z0-9]/gi, "").toUpperCase() || null
    : null;
  const documentContainers = (data: Record<string, unknown>): string[] => Array.isArray(data.container_numbers)
    ? [...new Set(data.container_numbers.map(referenceValue).filter((value): value is string => value !== null))].sort()
    : [];
  const compatibleDocumentReferences = (left: DiscrepancyDocument, right: DiscrepancyDocument): boolean => {
    const leftData = left.extracted_data ?? {};
    const rightData = right.extracted_data ?? {};
    const pairs = strongReferenceKeys.map((key) => [
      referenceValue(leftData[key]),
      referenceValue(rightData[key])
    ] as const).filter((pair): pair is readonly [string, string] => pair[0] !== null && pair[1] !== null);
    if (pairs.some(([leftValue, rightValue]) => leftValue !== rightValue)) return false;
    const leftHasReference = strongReferenceKeys.some((key) => referenceValue(leftData[key]) !== null);
    const rightHasReference = strongReferenceKeys.some((key) => referenceValue(rightData[key]) !== null);
    if (leftHasReference && rightHasReference && pairs.length === 0) return false;
    return true;
  };
  const compatiblePacketDocuments = (left: DiscrepancyDocument, right: DiscrepancyDocument): boolean => {
    if (!compatibleDocumentReferences(left, right)) return false;
    const leftContainers = documentContainers(left.extracted_data ?? {});
    const rightContainers = documentContainers(right.extracted_data ?? {});
    if (leftContainers.length && rightContainers.length) {
      return leftContainers.length === rightContainers.length
        && leftContainers.every((value, index) => value === rightContainers[index]);
    }
    return true;
  };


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
    ]],
    ["bill_of_lading", "consignment_note", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" },
      { key: "measurement_cbm", title: "Measurement variance", unit: "CBM" }
    ]],
    ["air_waybill", "packing_list", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" },
      { key: "measurement_cbm", title: "Measurement variance", unit: "CBM" }
    ]],
    ["air_waybill", "commercial_invoice", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" }
    ]],
    ["consignment_note", "packing_list", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" },
      { key: "measurement_cbm", title: "Measurement variance", unit: "CBM" }
    ]],
    ["delivery_order", "packing_list", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" }
    ]]
  ];

  for (const [leftType, rightType, fields] of comparePairs) {
    if (!documentTypes.has(leftType) || !documentTypes.has(rightType)) continue;
    const leftDocs = validDocuments.filter((doc) => doc.document_type === leftType);
    const rightDocs = validDocuments.filter((doc) => doc.document_type === rightType);

    for (const leftDoc of leftDocs) {
      for (const rightDoc of rightDocs) {
        if (!compatiblePacketDocuments(leftDoc, rightDoc)) continue;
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


  // The packet matrix is deliberately pair-agnostic after identity and
  // container-scope checks. This covers new transport document types without
  // silently omitting a comparison merely because a pair was not hard-coded.
  const allTradeDocuments = validDocuments.filter((doc) =>
    doc.document_type !== "other" && doc.document_type !== "unknown"
  );
  for (let leftIndex = 0; leftIndex < allTradeDocuments.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < allTradeDocuments.length; rightIndex += 1) {
      const leftDoc = allTradeDocuments[leftIndex];
      const rightDoc = allTradeDocuments[rightIndex];
      if (leftDoc.document_type === rightDoc.document_type) continue;
      if (!compatiblePacketDocuments(leftDoc, rightDoc)) continue;

      const leftData = leftDoc.extracted_data ?? {};
      const rightData = rightDoc.extracted_data ?? {};
      const numericFields = [
        { key: "gross_weight", title: "Gross-weight variance", unit: "kg", isWeight: true },
        { key: "net_weight", title: "Net-weight variance", unit: "kg", isWeight: true },
        { key: "package_count", title: "Package-count variance", unit: "packages", isWeight: false },
        { key: "measurement_cbm", title: "Volume variance", unit: "CBM", isWeight: false }
      ] as const;

      for (const field of numericFields) {
        const leftUnit = field.key === "net_weight"
          ? leftData.net_weight_unit ?? leftData.weight_unit
          : leftData.weight_unit;
        const rightUnit = field.key === "net_weight"
          ? rightData.net_weight_unit ?? rightData.weight_unit
          : rightData.weight_unit;
        const leftValue = field.isWeight
          ? weightInKg(leftData[field.key], leftUnit)
          : numericValue(leftData[field.key]);
        const rightValue = field.isWeight
          ? weightInKg(rightData[field.key], rightUnit)
          : numericValue(rightData[field.key]);
        if (leftValue === null || rightValue === null) continue;

        const difference = Math.abs(leftValue - rightValue);
        const variance = relativeVariancePercent(leftValue, rightValue);
        const exceedsTolerance = field.key === "package_count"
          ? leftValue !== rightValue
          : field.isWeight
            ? difference > 5 || variance > tolerancePercent
            : variance > tolerancePercent;
        if (!exceedsTolerance) continue;

        findings.push(makePairFinding(
          field.isWeight ? "CROSS_DOCUMENT_WEIGHT_VARIANCE" : "CROSS_DOCUMENT_NUMERIC_VARIANCE",
          field.key,
          field.title,
          field.key,
          leftDoc,
          rightDoc,
          {
            value: Number(leftValue.toFixed(3)),
            unit: field.unit,
            source_value: leftData[field.key],
            source_unit: leftUnit ?? null
          },
          {
            value: Number(rightValue.toFixed(3)),
            unit: field.unit,
            source_value: rightData[field.key],
            source_unit: rightUnit ?? null
          },
          "warning",
          field.isWeight
            ? field.title + " differs by " + difference.toFixed(2) + " kg (" + variance.toFixed(2)
              + "%). Review both source documents and their units before approval."
            : field.key === "package_count"
              ? field.title + " differs by " + difference.toFixed(0) + " " + field.unit + ". Review whether the packet includes split cargo, amended quantities or a partial manifest."
              : field.title + " differs by " + variance.toFixed(2) + "%, above the configured "
                + tolerancePercent.toFixed(2) + "% review tolerance."
        ));
      }

      if (!isCreditNote(leftData) && !isCreditNote(rightData)) {
        const leftCurrency = readCurrency(leftData);
        const rightCurrency = readCurrency(rightData);
        const leftDeclaredValue = numericValue(leftData.declared_value);
        const rightDeclaredValue = numericValue(rightData.declared_value);

        if (leftCurrency && rightCurrency && leftCurrency !== rightCurrency) {
          findings.push(makePairFinding(
            "CROSS_DOCUMENT_CURRENCY_MISMATCH",
            "declared_currency",
            "Declared currency differs",
            "declared_currency",
            leftDoc,
            rightDoc,
            leftCurrency,
            rightCurrency,
            "critical_review",
            "The " + labelForDocument(leftDoc.document_type) + " states " + leftCurrency
              + ", while the " + labelForDocument(rightDoc.document_type) + " states " + rightCurrency
              + ". Amounts are not compared until the source currency is verified."
          ));
        } else if (leftCurrency && rightCurrency && leftCurrency === rightCurrency
          && leftDeclaredValue !== null && rightDeclaredValue !== null) {
          const difference = Math.abs(leftDeclaredValue - rightDeclaredValue);
          const variance = relativeVariancePercent(leftDeclaredValue, rightDeclaredValue);
          if (difference > 0.01 && variance > tolerancePercent) {
            findings.push(makePairFinding(
              "CROSS_DOCUMENT_DECLARED_VALUE_VARIANCE",
              "declared_value",
              "Declared-value variance",
              "declared_value",
              leftDoc,
              rightDoc,
              { value: leftDeclaredValue, currency: leftCurrency },
              { value: rightDeclaredValue, currency: rightCurrency },
              "warning",
              "Declared value differs by " + difference.toFixed(2) + " " + leftCurrency
                + " (" + variance.toFixed(2) + "%). Verify the invoice scope and any amendment before approval."
            ));
          }
        }
      }

      const leftIncoterm = readIncoterm(leftData);
      const rightIncoterm = readIncoterm(rightData);
      if (leftIncoterm && rightIncoterm && leftIncoterm !== rightIncoterm) {
        findings.push(makePairFinding(
          "CROSS_DOCUMENT_INCOTERM_MISMATCH",
          "incoterms",
          "Incoterms differ",
          "incoterms",
          leftDoc,
          rightDoc,
          leftIncoterm,
          rightIncoterm,
          "warning",
          "The " + labelForDocument(leftDoc.document_type) + " states " + leftIncoterm
            + ", while the " + labelForDocument(rightDoc.document_type) + " states " + rightIncoterm
            + ". Verify the agreed rule and named place against the original commercial documents."
        ));
      }

      for (const fieldKey of ["shipper", "consignee"] as const) {
        const leftValue = leftData[fieldKey];
        const rightValue = rightData[fieldKey];
        if (typeof leftValue !== "string" || typeof rightValue !== "string") continue;
        const similarity = entitySimilarity(leftValue, rightValue);
        if (similarity >= 0.85) continue;
        const finding = makePairFinding(
          "CROSS_DOCUMENT_PARTY_MISMATCH",
          fieldKey,
          fieldKey === "shipper" ? "Shipper mismatch" : "Consignee mismatch",
          fieldKey,
          leftDoc,
          rightDoc,
          leftValue,
          rightValue,
          "warning",
          (fieldKey === "shipper" ? "Shipper" : "Consignee") + " differs between the "
            + labelForDocument(leftDoc.document_type) + " and " + labelForDocument(rightDoc.document_type)
            + ". Similarity is " + (similarity * 100).toFixed(1)
            + "%. Verify legal names, addresses and source documents."
        );
        finding.observed_values.similarity_score = Number(similarity.toFixed(4));
        findings.push(finding);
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
        if (!compatiblePacketDocuments(leftDoc, rightDoc)) continue;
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


  // Partial and amended container manifests must not be reconciled by comparing
  // aggregate totals from different cargo scopes.
  const operationalDocuments = validDocuments.filter((doc) => doc.document_type !== "other" && doc.document_type !== "unknown");
  for (let leftIndex = 0; leftIndex < operationalDocuments.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < operationalDocuments.length; rightIndex += 1) {
      const leftDoc = operationalDocuments[leftIndex];
      const rightDoc = operationalDocuments[rightIndex];
      if (!compatibleDocumentReferences(leftDoc, rightDoc)) continue;
      const leftContainers = documentContainers(leftDoc.extracted_data ?? {});
      const rightContainers = documentContainers(rightDoc.extracted_data ?? {});
      if (!leftContainers.length || !rightContainers.length) continue;
      const overlap = leftContainers.filter((value) => rightContainers.includes(value));
      if (!overlap.length) continue;
      if (leftContainers.length === rightContainers.length
        && leftContainers.every((value, index) => value === rightContainers[index])) continue;
      findings.push(makePairFinding(
        "CROSS_DOCUMENT_CONTAINER_SCOPE_PARTIAL",
        "container_numbers",
        "Container coverage differs",
        "container_numbers",
        leftDoc,
        rightDoc,
        leftContainers,
        rightContainers,
        "warning",
        "The " + labelForDocument(leftDoc.document_type) + " and " + labelForDocument(rightDoc.document_type)
          + " cover different container sets. " + overlap.length + " container(s) overlap. Aggregate weights, package counts and volume were not compared across these different scopes; verify whether this is a split shipment, partial manifest or amendment."
      ));
    }
  }

  // Compare invoice declared values only when both documents give the same
  // currency. Credit notes are handled as supporting documents, not invoices.
  const commercialDocuments = validDocuments.filter((doc) =>
    doc.document_type === "commercial_invoice" || doc.document_type === "bill_of_lading"
  );
  for (let leftIndex = 0; leftIndex < commercialDocuments.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < commercialDocuments.length; rightIndex += 1) {
      const leftDoc = commercialDocuments[leftIndex];
      const rightDoc = commercialDocuments[rightIndex];
      if (leftDoc.document_type === rightDoc.document_type) continue;
      if (!compatiblePacketDocuments(leftDoc, rightDoc)) continue;
      const leftData = leftDoc.extracted_data ?? {};
      const rightData = rightDoc.extracted_data ?? {};
      if (isCreditNote(leftData) || isCreditNote(rightData)) continue;

      const leftCurrency = readCurrency(leftData);
      const rightCurrency = readCurrency(rightData);
      const leftValue = numericValue(leftData.declared_value);
      const rightValue = numericValue(rightData.declared_value);
      if (leftCurrency && rightCurrency && leftCurrency !== rightCurrency) {
        findings.push(makePairFinding(
          "CROSS_DOCUMENT_CURRENCY_MISMATCH",
          "declared_currency",
          "Declared currency differs",
          "declared_currency",
          leftDoc,
          rightDoc,
          leftCurrency,
          rightCurrency,
          "critical_review",
          "The " + labelForDocument(leftDoc.document_type) + " states " + leftCurrency
            + ", while the " + labelForDocument(rightDoc.document_type) + " states " + rightCurrency
            + ". Monetary values cannot be reconciled until the source currency is verified."
        ));
      } else if (leftCurrency && rightCurrency && leftCurrency === rightCurrency
        && leftValue !== null && rightValue !== null) {
        const difference = leftValue - rightValue;
        const variance = relativeVariancePercent(leftValue, rightValue);
        if (Math.abs(difference) > 0.01 && variance > tolerancePercent) {
          findings.push(makePairFinding(
            "CROSS_DOCUMENT_DECLARED_VALUE_VARIANCE",
            "declared_value",
            "Declared-value variance",
            "declared_value",
            leftDoc,
            rightDoc,
            { value: leftValue, currency: leftCurrency },
            { value: rightValue, currency: rightCurrency },
            "warning",
            "Declared value differs by " + Math.abs(difference).toFixed(2) + " " + leftCurrency
              + " (" + variance.toFixed(2) + "%). Check amendments, invoice scope, currency and the original source documents before approval."
          ));
        }
      }

      const leftIncoterm = readIncoterm(leftData);
      const rightIncoterm = readIncoterm(rightData);
      if (leftIncoterm && rightIncoterm && leftIncoterm !== rightIncoterm) {
        findings.push(makePairFinding(
          "CROSS_DOCUMENT_INCOTERM_MISMATCH",
          "incoterms",
          "Incoterms differ",
          "incoterms",
          leftDoc,
          rightDoc,
          leftIncoterm,
          rightIncoterm,
          "warning",
          "The " + labelForDocument(leftDoc.document_type) + " states " + leftIncoterm
            + ", while the " + labelForDocument(rightDoc.document_type) + " states " + rightIncoterm
            + ". Confirm the agreed Incoterms rule and named place against the executed commercial documents."
        ));
      }
    }
  }

  // Compare party names on air waybills and delivery orders against the
  // existing base-document matrix. This remains a review signal, not identity proof.
  for (const additionalType of ["air_waybill", "delivery_order"]) {
    for (const baseType of ["bill_of_lading", "commercial_invoice", "packing_list", "consignment_note"]) {
      const baseDocs = validDocuments.filter((doc) => doc.document_type === baseType);
      const otherDocs = validDocuments.filter((doc) => doc.document_type === additionalType);
      for (const leftDoc of baseDocs) {
        for (const rightDoc of otherDocs) {
          if (!compatiblePacketDocuments(leftDoc, rightDoc)) continue;
          for (const fieldKey of ["shipper", "consignee"] as const) {
            const leftValue = leftDoc.extracted_data?.[fieldKey];
            const rightValue = rightDoc.extracted_data?.[fieldKey];
            if (typeof leftValue !== "string" || typeof rightValue !== "string") continue;
            const similarity = entitySimilarity(leftValue, rightValue);
            if (similarity >= 0.85) continue;
            const finding = makePairFinding(
              "CROSS_DOCUMENT_PARTY_MISMATCH",
              fieldKey,
              fieldKey === "shipper" ? "Shipper mismatch" : "Consignee mismatch",
              fieldKey,
              leftDoc,
              rightDoc,
              leftValue,
              rightValue,
              "warning",
              (fieldKey === "shipper" ? "Shipper" : "Consignee")
                + " name differs between the " + labelForDocument(leftDoc.document_type) + " and "
                + labelForDocument(rightDoc.document_type) + ". Review the legal entity names and original source documents."
            );
            finding.observed_values.similarity_score = Number(similarity.toFixed(4));
            findings.push(finding);
          }
        }
      }
    }
  }

  const billOfLadingDocs = validDocuments.filter((doc) => doc.document_type === "bill_of_lading");
  const invoiceDocs = validDocuments.filter((doc) => doc.document_type === "commercial_invoice");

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

  const seen = new Set<string>();
  return findings.filter((finding) => {
    const key = `${finding.rule_code}:${finding.field_key}:${[...finding.source_document_ids].sort().join(":")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
