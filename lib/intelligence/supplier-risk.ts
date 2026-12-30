export type SupplierRiskShipment = {
  id: string;
  organization_id: string;
  shipper: string | null;
  status?: string | null;
};

export type SupplierRiskDocument = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  extraction_review_status: string | null;
  missing_fields?: string[] | null;
};

export type SupplierRiskDiscrepancy = {
  id: string;
  organization_id: string;
  shipment_id: string;
  severity: string | null;
  status: string | null;
  field_key?: string | null;
  rule_code?: string | null;
};

export type SupplierRiskOrganization = {
  id: string;
  name: string;
};

export type SupplierRiskProfile = {
  organizationId: string;
  organizationName: string;
  supplierName: string;
  shipmentCount: number;
  shipmentExceptionCount: number;
  documentCount: number;
  approvedDocumentCount: number;
  rejectedDocumentCount: number;
  pendingDocumentCount: number;
  reviewedDocumentCount: number;
  incompleteDocumentCount: number;
  openDiscrepancyCount: number;
  openCriticalDiscrepancyCount: number;
  openWarningDiscrepancyCount: number;
  weightDiscrepancyCount: number;
  classificationDiscrepancyCount: number;
  indexScore: number | null;
  evidenceLevel: "insufficient" | "emerging" | "established";
  signalBand: "limited_recorded_signals" | "monitor" | "attention" | "insufficient_history";
};

export type SupplierRiskIndex = {
  profiles: SupplierRiskProfile[];
  totals: {
    supplierCount: number;
    eligibleSupplierCount: number;
    shipmentCount: number;
    shipmentsWithoutShipper: number;
    documentCount: number;
    reviewedDocumentCount: number;
    openDiscrepancyCount: number;
  };
  methodology: {
    minimumShipments: number;
    minimumReviewedDocuments: number;
    scoreMeaning: string;
    identityMeaning: string;
  };
};

function normalizedName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en");
}

function tenantRecordKey(organizationId: string, recordId: string): string {
  return organizationId + "\u0000" + recordId;
}

function finiteCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function buildSupplierRiskIndex(input: {
  organizations: SupplierRiskOrganization[];
  shipments: SupplierRiskShipment[];
  documents: SupplierRiskDocument[];
  discrepancies: SupplierRiskDiscrepancy[];
}): SupplierRiskIndex {
  const organizationNames = new Map(input.organizations.map((item) => [item.id, item.name]));
  const shipmentToSupplier = new Map<string, string>();
  const profiles = new Map<string, SupplierRiskProfile>();
  let shipmentsWithoutShipper = 0;

  for (const shipment of input.shipments) {
    if (!shipment.id || !shipment.organization_id) continue;
    const normalized = normalizedName(shipment.shipper);
    if (!normalized) {
      shipmentsWithoutShipper += 1;
      continue;
    }

    const groupKey = tenantRecordKey(shipment.organization_id, normalized);
    shipmentToSupplier.set(tenantRecordKey(shipment.organization_id, shipment.id), groupKey);
    let profile = profiles.get(groupKey);
    if (!profile) {
      profile = {
        organizationId: shipment.organization_id,
        organizationName: organizationNames.get(shipment.organization_id) ?? "Workspace",
        supplierName: String(shipment.shipper).trim().replace(/\s+/g, " "),
        shipmentCount: 0,
        shipmentExceptionCount: 0,
        documentCount: 0,
        approvedDocumentCount: 0,
        rejectedDocumentCount: 0,
        pendingDocumentCount: 0,
        reviewedDocumentCount: 0,
        incompleteDocumentCount: 0,
        openDiscrepancyCount: 0,
        openCriticalDiscrepancyCount: 0,
        openWarningDiscrepancyCount: 0,
        weightDiscrepancyCount: 0,
        classificationDiscrepancyCount: 0,
        indexScore: null,
        evidenceLevel: "insufficient",
        signalBand: "insufficient_history"
      };
      profiles.set(groupKey, profile);
    }
    profile.shipmentCount += 1;
    if (String(shipment.status ?? "").toLowerCase() === "exception") {
      profile.shipmentExceptionCount += 1;
    }
  }

  for (const document of input.documents) {
    if (!document.id || !document.organization_id || !document.shipment_id) continue;
    const groupKey = shipmentToSupplier.get(tenantRecordKey(document.organization_id, document.shipment_id));
    const profile = groupKey ? profiles.get(groupKey) : undefined;
    if (!profile) continue;

    profile.documentCount += 1;
    const reviewStatus = String(document.extraction_review_status ?? "").toLowerCase();
    if (reviewStatus === "approved") profile.approvedDocumentCount += 1;
    else if (reviewStatus === "rejected") profile.rejectedDocumentCount += 1;
    else if (reviewStatus === "pending") profile.pendingDocumentCount += 1;

    if (Array.isArray(document.missing_fields) && document.missing_fields.some((field) => typeof field === "string" && field.trim())) {
      profile.incompleteDocumentCount += 1;
    }
  }

  for (const discrepancy of input.discrepancies) {
    if (!discrepancy.id || !discrepancy.organization_id || !discrepancy.shipment_id) continue;
    if (String(discrepancy.status ?? "").toLowerCase() !== "open") continue;
    const groupKey = shipmentToSupplier.get(tenantRecordKey(discrepancy.organization_id, discrepancy.shipment_id));
    const profile = groupKey ? profiles.get(groupKey) : undefined;
    if (!profile) continue;

    profile.openDiscrepancyCount += 1;
    const severity = String(discrepancy.severity ?? "").toLowerCase();
    if (severity === "critical_review" || severity === "critical") profile.openCriticalDiscrepancyCount += 1;
    else if (severity === "warning") profile.openWarningDiscrepancyCount += 1;

    const fieldSignal = (String(discrepancy.field_key ?? "") + " " + String(discrepancy.rule_code ?? "")).toLowerCase();
    if (/weight|gross|net/.test(fieldSignal)) profile.weightDiscrepancyCount += 1;
    if (/hs.?code|tariff|classif/.test(fieldSignal)) profile.classificationDiscrepancyCount += 1;
  }

  const profileRows = [...profiles.values()].map((profile) => {
    profile.reviewedDocumentCount = profile.approvedDocumentCount + profile.rejectedDocumentCount;
    const enoughEvidence = profile.shipmentCount >= 3 && profile.reviewedDocumentCount >= 5;
    if (enoughEvidence) {
      const rejectionRate = profile.rejectedDocumentCount / profile.reviewedDocumentCount;
      const incompleteRate = profile.documentCount ? profile.incompleteDocumentCount / profile.documentCount : 0;
      const criticalPerShipment = Math.min(1, profile.openCriticalDiscrepancyCount / profile.shipmentCount);
      const warningPerShipment = Math.min(1, profile.openWarningDiscrepancyCount / profile.shipmentCount);
      const penalty = (rejectionRate * 40) + (criticalPerShipment * 35) + (warningPerShipment * 15) + (incompleteRate * 10);
      profile.indexScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));
      profile.evidenceLevel = profile.shipmentCount >= 10 && profile.reviewedDocumentCount >= 20
        ? "established"
        : "emerging";
      profile.signalBand = profile.indexScore >= 85
        ? "limited_recorded_signals"
        : profile.indexScore >= 65
          ? "monitor"
          : "attention";
    }
    return profile;
  }).sort((left, right) => {
    if (left.indexScore === null && right.indexScore !== null) return 1;
    if (left.indexScore !== null && right.indexScore === null) return -1;
    if (left.indexScore !== null && right.indexScore !== null && left.indexScore !== right.indexScore) {
      return left.indexScore - right.indexScore;
    }
    return left.supplierName.localeCompare(right.supplierName);
  });

  return {
    profiles: profileRows,
    totals: {
      supplierCount: profileRows.length,
      eligibleSupplierCount: profileRows.filter((profile) => profile.indexScore !== null).length,
      shipmentCount: input.shipments.length,
      shipmentsWithoutShipper,
      documentCount: profileRows.reduce((sum, profile) => sum + profile.documentCount, 0),
      reviewedDocumentCount: profileRows.reduce((sum, profile) => sum + profile.reviewedDocumentCount, 0),
      openDiscrepancyCount: profileRows.reduce((sum, profile) => sum + profile.openDiscrepancyCount, 0)
    },
    methodology: {
      minimumShipments: 3,
      minimumReviewedDocuments: 5,
      scoreMeaning: "A transparent 0-100 index of recorded document-review and open-discrepancy signals. It is not a probability, supplier certification, legal determination or assessment of the cause of a shipment exception.",
      identityMeaning: "Profiles group the shipper value recorded on a shipment. A shipper may differ from the manufacturer, vendor, exporter of record or contracting supplier."
    }
  };
}
