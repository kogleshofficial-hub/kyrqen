import test from "node:test";
import assert from "node:assert/strict";
import { buildSupplierRiskIndex } from "./supplier-risk.ts";

const organizations = [
  { id: "org-a", name: "Alpha Forwarding" },
  { id: "org-b", name: "Beta Forwarding" }
];

test("does not produce a score below the minimum evidence threshold", () => {
  const result = buildSupplierRiskIndex({
    organizations,
    shipments: [
      { id: "s-1", organization_id: "org-a", shipper: "Northstar Parts" },
      { id: "s-2", organization_id: "org-a", shipper: "Northstar Parts" }
    ],
    documents: [
      { id: "d-1", organization_id: "org-a", shipment_id: "s-1", extraction_review_status: "approved" },
      { id: "d-2", organization_id: "org-a", shipment_id: "s-2", extraction_review_status: "rejected" }
    ],
    discrepancies: []
  });

  assert.equal(result.profiles.length, 1);
  assert.equal(result.profiles[0].indexScore, null);
  assert.equal(result.profiles[0].signalBand, "insufficient_history");
  assert.equal(result.totals.eligibleSupplierCount, 0);
});

test("aggregates normalised shipper names only within the same workspace", () => {
  const result = buildSupplierRiskIndex({
    organizations,
    shipments: [
      { id: "a-1", organization_id: "org-a", shipper: " Northstar  Parts " },
      { id: "a-2", organization_id: "org-a", shipper: "NORTHSTAR PARTS" },
      { id: "a-3", organization_id: "org-a", shipper: "Northstar Parts" },
      { id: "b-1", organization_id: "org-b", shipper: "Northstar Parts" }
    ],
    documents: [],
    discrepancies: []
  });

  assert.equal(result.profiles.length, 2);
  assert.deepEqual(
    result.profiles.map((profile) => profile.organizationId).sort(),
    ["org-a", "org-b"]
  );
  assert.equal(result.profiles.find((profile) => profile.organizationId === "org-a")?.shipmentCount, 3);
});

test("calculates an auditable signal index from reviewed documents and open discrepancies", () => {
  const result = buildSupplierRiskIndex({
    organizations,
    shipments: [
      { id: "s-1", organization_id: "org-a", shipper: "Northstar Parts" },
      { id: "s-2", organization_id: "org-a", shipper: "Northstar Parts" },
      { id: "s-3", organization_id: "org-a", shipper: "Northstar Parts", status: "exception" }
    ],
    documents: [
      { id: "d-1", organization_id: "org-a", shipment_id: "s-1", extraction_review_status: "approved" },
      { id: "d-2", organization_id: "org-a", shipment_id: "s-1", extraction_review_status: "approved" },
      { id: "d-3", organization_id: "org-a", shipment_id: "s-2", extraction_review_status: "approved", missing_fields: ["gross_weight"] },
      { id: "d-4", organization_id: "org-a", shipment_id: "s-2", extraction_review_status: "rejected" },
      { id: "d-5", organization_id: "org-a", shipment_id: "s-3", extraction_review_status: "approved" },
      { id: "d-pending", organization_id: "org-a", shipment_id: "s-3", extraction_review_status: "pending" }
    ],
    discrepancies: [
      { id: "x-1", organization_id: "org-a", shipment_id: "s-1", severity: "critical_review", status: "open", field_key: "gross_weight" },
      { id: "x-2", organization_id: "org-a", shipment_id: "s-2", severity: "warning", status: "open", field_key: "hs_codes" },
      { id: "x-3", organization_id: "org-a", shipment_id: "s-3", severity: "critical_review", status: "resolved", field_key: "gross_weight" }
    ]
  });

  const profile = result.profiles[0];
  assert.equal(profile.indexScore !== null, true);
  assert.equal(profile.evidenceLevel, "emerging");
  assert.equal(profile.shipmentCount, 3);
  assert.equal(profile.reviewedDocumentCount, 5);
  assert.equal(profile.pendingDocumentCount, 1);
  assert.equal(profile.rejectedDocumentCount, 1);
  assert.equal(profile.incompleteDocumentCount, 1);
  assert.equal(profile.openDiscrepancyCount, 2);
  assert.equal(profile.openCriticalDiscrepancyCount, 1);
  assert.equal(profile.openWarningDiscrepancyCount, 1);
  assert.equal(profile.weightDiscrepancyCount, 1);
  assert.equal(profile.classificationDiscrepancyCount, 1);
  assert.equal(profile.shipmentExceptionCount, 1);
  assert.ok(profile.indexScore < 100);
});

test("ignores unlinked records and keeps missing shipper activity visible", () => {
  const result = buildSupplierRiskIndex({
    organizations,
    shipments: [
      { id: "s-1", organization_id: "org-a", shipper: null },
      { id: "s-2", organization_id: "org-a", shipper: "Northstar Parts" }
    ],
    documents: [
      { id: "d-1", organization_id: "org-a", shipment_id: null, extraction_review_status: "rejected" },
      { id: "d-2", organization_id: "org-b", shipment_id: "s-2", extraction_review_status: "rejected" }
    ],
    discrepancies: [
      { id: "x-1", organization_id: "org-b", shipment_id: "s-2", severity: "critical_review", status: "open" }
    ]
  });

  assert.equal(result.totals.shipmentsWithoutShipper, 1);
  assert.equal(result.totals.documentCount, 0);
  assert.equal(result.totals.openDiscrepancyCount, 0);
  assert.equal(result.profiles[0].documentCount, 0);
  assert.equal(result.profiles[0].indexScore, null);
});
