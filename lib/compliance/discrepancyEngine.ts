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

  // Monetary and commercial-term checks are deliberately separate from
  // physical cargo checks. A currency mismatch must never be treated as a
  // numeric variance because the values are not directly comparable.
  const isCreditNote = (data: Record<string, unknown>) => {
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

  const operationalDocuments = validDocuments.filter((doc) => doc.document_type !== "other" && doc.document_type !== "unknown");
  // A subset or superset of container identifiers can represent split
  // cargo, an amended manifest or a partial packet. Do not compare aggregate
  // weights/packages across those scopes; surface the scope difference instead.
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

  for (let leftIndex = 0; leftIndex < operationalDocuments.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < operationalDocuments.length; rightIndex += 1) {
      const leftDoc = operationalDocuments[leftIndex];
      const rightDoc = operationalDocuments[rightIndex];
      if (leftDoc.document_type === rightDoc.document_type) continue;
      if (!compatiblePacketDocuments(leftDoc, rightDoc)) continue;

      const leftData = leftDoc.extracted_data ?? {};
      const rightData = rightDoc.extracted_data ?? {};

      const leftCurrency = readCurrency(leftData);
      const rightCurrency = readCurrency(rightData);
      const leftValue = numericValue(leftData.declared_value);
      const rightValue = numericValue(rightData.declared_value);
      const leftIsMonetaryDocument = leftDoc.document_type === "commercial_invoice"
        || leftDoc.document_type === "bill_of_lading";
      const rightIsMonetaryDocument = rightDoc.document_type === "commercial_invoice"
        || rightDoc.document_type === "bill_of_lading";

      if (leftIsMonetaryDocument && rightIsMonetaryDocument
        && !isCreditNote(leftData) && !isCreditNote(rightData)) {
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
            `The ${labelForDocument(leftDoc.document_type)} states ${leftCurrency}, while the ${labelForDocument(rightDoc.document_type)} states ${rightCurrency}. Monetary values cannot be reconciled until the source currency is verified.`
          ));
        } else if (leftValue !== null && rightValue !== null
          && (!leftCurrency || !rightCurrency || leftCurrency === rightCurrency)) {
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
              `Declared value differs by ${Math.abs(difference).toFixed(2)} ${leftCurrency ?? "currency units"} (${variance.toFixed(2)}%). Check amendments, invoice scope, currency and the original source documents before approval.`
            ));
          }
        }
      }

      const leftIncoterm = readIncoterm(leftData);
      const rightIncoterm = readIncoterm(rightData);
      if (leftIncoterm && rightIncoterm && leftIncoterm !== rightIncoterm
        && (leftDoc.document_type === "commercial_invoice" || rightDoc.document_type === "commercial_invoice")) {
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
          `The ${labelForDocument(leftDoc.document_type)} states ${leftIncoterm}, while the ${labelForDocument(rightDoc.document_type)} states ${rightIncoterm}. Confirm the agreed Incoterms rule and named place against the executed commercial documents.`
        ));
      }
    }
  }

  // Extend party-name comparisons to every operational document type. A
  // fuzzy match is a review aid only; it does not establish legal identity.
  const additionalPartyTypes = new Set(["air_waybill", "delivery_order"]);
  for (const partyType of additionalPartyTypes) {
    for (const baseType of ["bill_of_lading", "commercial_invoice", "packing_list", "consignment_note"]) {
      const leftDocs = validDocuments.filter((doc) => doc.document_type === baseType);
      const rightDocs = validDocuments.filter((doc) => doc.document_type === partyType);
      for (const leftDoc of leftDocs) {
        for (const rightDoc of rightDocs) {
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
              `${fieldKey === "shipper" ? "Shipper" : "Consignee"} mismatch`,
              fieldKey,
              leftDoc,
              rightDoc,
              leftValue,
              rightValue,
              "warning",
              `${fieldKey === "shipper" ? "Shipper" : "Consignee"} name differs between the ${labelForDocument(leftDoc.document_type)} and ${labelForDocument(rightDoc.document_type)}. Review the legal entity names and source documents; this comparison does not resolve corporate aliases.`
            );
            finding.observed_values.similarity_score = Number(similarity.toFixed(4));
            findings.push(finding);
          }
        }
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
