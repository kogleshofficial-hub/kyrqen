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
    customs_declaration: "Customs Declaration",
    certificate_of_origin: "Certificate of Origin",
    consignment_note: "Consignment Note",
    air_waybill: "Air Waybill",
    delivery_order: "Delivery Order"
  };
  return labels[type] ?? type.replaceAll("_", " ");
}

function relativeVariancePercent(left: number, right: number): number {
  const denominator = Math.max(Math.abs(left), Math.abs(right));
  return denominator === 0 ? 0 : Math.abs(left - right) / denominator * 100;
}

function normalizedCurrency(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

function incotermCode(data: Record<string, unknown>): string | null {
  const raw = data.incoterms ?? data.trade_terms;
  if (typeof raw !== "string") return null;
  return raw.toUpperCase().match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/)?.[1] ?? null;
}

function partyValue(data: Record<string, unknown>, fieldKey: string): unknown {
  const nested = data.document_specific_fields;
  const specific = nested && typeof nested === "object" && !Array.isArray(nested)
    ? nested as Record<string, unknown>
    : {};
  if (fieldKey === "shipper") {
    return data.shipper ?? specific.supplier_name ?? specific.manufacturer_name;
  }
  if (fieldKey === "consignee") {
    return data.consignee ?? specific.buyer_name;
  }
  return data[fieldKey];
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
  tolerancePercent = 0.5,
  strictWeightCheck = true,
  incotermsCheck = true
): ShipmentDiscrepancy[] {
  const findings: ShipmentDiscrepancy[] = [];
  const validDocuments = documents.filter((doc) => doc.extracted_data && typeof doc.extracted_data === "object");

  for (const doc of validDocuments) {
    const data = doc.extracted_data ?? {};
    const gross = weightInKg(data.gross_weight, data.weight_unit);
    const net = weightInKg(data.net_weight, data.net_weight_unit ?? data.weight_unit);

    if (strictWeightCheck && gross !== null && net !== null && net > gross) {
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
    ["bill_of_lading", "air_waybill", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" },
      { key: "measurement_cbm", title: "Measurement variance", unit: "CBM" }
    ]],
    ["packing_list", "consignment_note", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" },
      { key: "measurement_cbm", title: "Measurement variance", unit: "CBM" }
    ]],
    ["packing_list", "air_waybill", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" },
      { key: "measurement_cbm", title: "Measurement variance", unit: "CBM" }
    ]],
    ["air_waybill", "consignment_note", [
      { key: "gross_weight", title: "Gross-weight variance", unit: "weight units" },
      { key: "net_weight", title: "Net-weight variance", unit: "weight units" },
      { key: "package_count", title: "Package-count variance", unit: "packages" }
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
          const isWeight = field.key.endsWith("weight");
          if (isWeight && !strictWeightCheck) continue;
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

          const signedDifference = rightValue - leftValue;
          const signedDifferenceText = `${signedDifference > 0 ? "+" : ""}${signedDifference.toFixed(2)}`;
          const finding = makePairFinding(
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
              ? `${field.title} has a signed delta of ${signedDifferenceText} kg from ${labelForDocument(leftDoc.document_type)} to ${labelForDocument(rightDoc.document_type)} (absolute difference ${absoluteDifference.toFixed(2)} kg; ${variance.toFixed(2)}%). Flagged because the difference exceeds 5 kg or ${tolerancePercent.toFixed(2)}%. Confirm both source documents and units.`
              : `${field.title} has a signed delta of ${signedDifferenceText} ${leftUnit} from ${labelForDocument(leftDoc.document_type)} to ${labelForDocument(rightDoc.document_type)} (${variance.toFixed(2)}%), above the configured ${tolerancePercent.toFixed(2)}% review tolerance. Confirm both source documents and their units.`
          );
          finding.observed_values.delta = {
            value: Number(signedDifference.toFixed(3)),
            direction: "right_minus_left",
            unit: leftUnit
          };
          finding.observed_values.absolute_difference = Number(absoluteDifference.toFixed(3));
          findings.push(finding);
        }
      }
    }
  }

  // Compare parties across each distinct document type, including Certificates of Origin.
  for (let leftIndex = 0; leftIndex < validDocuments.length; leftIndex += 1) {
    const leftDoc = validDocuments[leftIndex];
    const leftData = leftDoc.extracted_data ?? {};
    for (let rightIndex = leftIndex + 1; rightIndex < validDocuments.length; rightIndex += 1) {
      const rightDoc = validDocuments[rightIndex];
      if (leftDoc.document_type === rightDoc.document_type) continue;
      const rightData = rightDoc.extracted_data ?? {};
      for (const fieldKey of ["shipper", "consignee"] as const) {
        const leftValue = partyValue(leftData, fieldKey);
        const rightValue = partyValue(rightData, fieldKey);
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
          `${fieldKey === "shipper" ? "Shipper / supplier / manufacturer" : "Consignee / buyer"} names differ between ${labelForDocument(leftDoc.document_type)} and ${labelForDocument(rightDoc.document_type)}. Name similarity is ${(similarity * 100).toFixed(1)}%, below the 85% review threshold. Review legal entity names, addresses and registration identifiers; this check does not resolve corporate aliases.`
        );
        finding.observed_values.similarity_score = Number(similarity.toFixed(4));
        findings.push(finding);
      }
    }
  }

  // Never compare declared amounts across currencies without an explicit,
  // traceable exchange-rate source and conversion timestamp.
  const comparableDocuments = validDocuments.filter((doc) =>
    !["other", "unknown"].includes(doc.document_type)
  );
  for (let leftIndex = 0; leftIndex < comparableDocuments.length; leftIndex += 1) {
    const leftDoc = comparableDocuments[leftIndex];
    const leftData = leftDoc.extracted_data ?? {};
    const leftCurrency = normalizedCurrency(leftData.declared_currency);
    const leftAmount = numericValue(leftData.declared_value);
    const leftIncoterm = incotermsCheck ? incotermCode(leftData) : null;
    for (let rightIndex = leftIndex + 1; rightIndex < comparableDocuments.length; rightIndex += 1) {
      const rightDoc = comparableDocuments[rightIndex];
      if (leftDoc.document_type === rightDoc.document_type) continue;
      const rightData = rightDoc.extracted_data ?? {};
      const rightCurrency = normalizedCurrency(rightData.declared_currency);
      const rightAmount = numericValue(rightData.declared_value);
      const rightIncoterm = incotermsCheck ? incotermCode(rightData) : null;

      if (leftCurrency && rightCurrency && leftCurrency !== rightCurrency) {
        findings.push(makePairFinding(
          "CROSS_DOCUMENT_CURRENCY_MISMATCH",
          "declared_currency",
          "Declared currency mismatch",
          "declared_currency",
          leftDoc,
          rightDoc,
          leftCurrency,
          rightCurrency,
          "warning",
          `${labelForDocument(leftDoc.document_type)} states ${leftCurrency}, while ${labelForDocument(rightDoc.document_type)} states ${rightCurrency}. Amounts were not compared because no traceable exchange-rate conversion was supplied.`
        ));
      } else if (leftCurrency && rightCurrency && leftCurrency === rightCurrency
        && leftAmount !== null && rightAmount !== null) {
        const difference = rightAmount - leftAmount;
        const absoluteDifference = Math.abs(difference);
        const variance = relativeVariancePercent(leftAmount, rightAmount);
        if (variance > tolerancePercent) {
          const signed = `${difference > 0 ? "+" : ""}${difference.toFixed(2)}`;
          const finding = makePairFinding(
            "CROSS_DOCUMENT_DECLARED_VALUE_VARIANCE",
            "declared_value",
            "Declared-value variance",
            "declared_value",
            leftDoc,
            rightDoc,
            { value: leftAmount, currency: leftCurrency },
            { value: rightAmount, currency: rightCurrency },
            "warning",
            `Declared value has a signed delta of ${signed} ${leftCurrency} from ${labelForDocument(leftDoc.document_type)} to ${labelForDocument(rightDoc.document_type)} (absolute difference ${absoluteDifference.toFixed(2)} ${leftCurrency}; ${variance.toFixed(2)}%). Confirm invoice revision, shipment scope and declared-value basis.`
          );
          finding.observed_values.delta = {
            value: Number(difference.toFixed(2)),
            direction: "right_minus_left",
            currency: leftCurrency
          };
          finding.observed_values.absolute_difference = Number(absoluteDifference.toFixed(2));
          findings.push(finding);
        }
      }

      if (leftIncoterm && rightIncoterm && leftIncoterm !== rightIncoterm) {
        findings.push(makePairFinding(
          "CROSS_DOCUMENT_INCOTERM_MISMATCH",
          "incoterms",
          "Incoterm mismatch",
          "incoterms",
          leftDoc,
          rightDoc,
          leftIncoterm,
          rightIncoterm,
          "warning",
          `${labelForDocument(leftDoc.document_type)} states ${leftIncoterm}, while ${labelForDocument(rightDoc.document_type)} states ${rightIncoterm}. Verify the applicable Incoterms edition, named place and contract before approval.`
        ));
      }
    }
  }

  const billOfLadingDocs = validDocuments.filter((doc) => doc.document_type === "bill_of_lading");
  const invoiceDocs = validDocuments.filter((doc) => doc.document_type === "commercial_invoice");

  if (incotermsCheck) for (const billDoc of billOfLadingDocs) {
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
