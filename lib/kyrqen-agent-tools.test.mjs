import test from "node:test";
import assert from "node:assert/strict";
import { runKyrqenAgentTools } from "./kyrqen-agent-tools.ts";

const emptyWorkspace = {
  workspaceName: "Test Desk",
  shipmentCount: 1,
  documentCount: 1,
  pendingCount: 1,
  discrepancyCount: 1,
  documents: [{ file_name: "friday_silambam_storybook.pdf", extraction_review_status: "pending", missing_fields: ["shipment_reference_or_tracking_number"], processing_error: null, extracted_data: {} }],
  shipments: [],
  discrepancies: []
};

test("checks the ISO 6346 check digit before answering", () => {
  const result = runKyrqenAgentTools("Check container MSKU9048215", emptyWorkspace);
  const check = result.verifiedFacts.containerChecks[0];
  assert.equal(check.container, "MSKU9048215");
  assert.equal(check.valid, false);
  assert.equal(check.suppliedDigit, 5);
  assert.equal(check.expectedDigit, 1);
});

test("checks Master AWB Mod-7", () => {
  const result = runKyrqenAgentTools("Check AWB 99912345675", emptyWorkspace);
  const check = result.verifiedFacts.airWaybillChecks[0];
  assert.equal(check.valid, true);
  assert.equal(check.expectedDigit, 5);
});

test("converts workspace weights and flags net above gross", () => {
  const workspace = { ...emptyWorkspace, documents: [{ file_name: "packing-list.pdf", extraction_review_status: "pending", missing_fields: [], extracted_data: { gross_weight: 12000, net_weight: 12000, weight_unit: "kg" } }], shipments: [{ gross_weight: 12000, weight_unit: "kg", net_weight: 12200, net_weight_unit: "kg" }] };
  const result = runKyrqenAgentTools("Compare the weights in this packet", workspace);
  const comparison = result.verifiedFacts.weightComparisons.find(item => item.source === "Shipment record");
  assert.equal(comparison.netExceedsGross, true);
  assert.equal(comparison.differenceKg, 200);
});

test("recognizes Incoterms and known port codes without claiming a contract breach", () => {
  const result = runKyrqenAgentTools("Review CIF freight collect from MYPKG to SGSIN", emptyWorkspace);
  assert.deepEqual(result.verifiedFacts.ports, [{ code: "MYPKG", name: "Port Klang", country: "Malaysia" }, { code: "SGSIN", name: "Singapore", country: "Singapore" }]);
  assert.deepEqual(result.verifiedFacts.incotermFreightReview.potentialConflicts, ["CIF"]);
  assert.match(result.localSummary, /Potential conflict/);
});

test("prepares a supplier correction draft from the pending workspace file", () => {
  const result = runKyrqenAgentTools("Write a WhatsApp message to the supplier", emptyWorkspace, "en");
  const draft = result.verifiedFacts.supplierCorrectionDraft;
  assert.equal(draft.fileName, "friday_silambam_storybook.pdf");
  assert.equal(draft.sent, false);
  assert.match(draft.chat, /shipment_reference_or_tracking_number/);
});

test("compares gross weight between a Bill of Lading and Packing List in the same shipment", () => {
  const workspace = {
    ...emptyWorkspace,
    documents: [
      { shipment_id: "shipment-1", document_type: "bill_of_lading", file_name: "bill-of-lading.pdf", extracted_data: { gross_weight: 12000, weight_unit: "kg" } },
      { shipment_id: "shipment-1", document_type: "packing_list", file_name: "packing-list.pdf", extracted_data: { gross_weight: 12.12, weight_unit: "mt" } }
    ]
  };
  const result = runKyrqenAgentTools("Compare the Bill of Lading and Packing List weights", workspace);
  const comparison = result.verifiedFacts.crossDocumentWeightComparisons[0];
  assert.equal(comparison.sourceFile, "bill-of-lading.pdf");
  assert.equal(comparison.comparedFile, "packing-list.pdf");
  assert.equal(comparison.differenceKg, 120);
});
