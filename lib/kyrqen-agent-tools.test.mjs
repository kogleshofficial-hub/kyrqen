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
  shipments: []
};

test("checks the ISO 6346 check digit before answering", () => {
  const result = runKyrqenAgentTools("Check container MSKU9048215", emptyWorkspace);
  const check = (result.verifiedFacts.containerChecks as Array<{ container: string; valid: boolean; suppliedDigit: number; expectedDigit: number }>)[0];
  assert.equal(check.container, "MSKU9048215");
  assert.equal(check.valid, false);
  assert.equal(check.suppliedDigit, 5);
  assert.equal(check.expectedDigit, 1);
});

test("checks Master AWB Mod-7", () => {
  const result = runKyrqenAgentTools("Check AWB 99912345675", emptyWorkspace);
  const check = (result.verifiedFacts.airWaybillChecks as Array<{ valid: boolean; expectedDigit: number }>)[0];
  assert.equal(check.valid, true);
  assert.equal(check.expectedDigit, 5);
});

test("converts workspace weights and flags net above gross", () => {
  const workspace = { ...emptyWorkspace, documents: [{ file_name: "packing-list.pdf", extraction_review_status: "pending", missing_fields: [], extracted_data: { gross_weight: 12000, net_weight: 12000, weight_unit: "kg" } }], shipments: [{ gross_weight: 12000, weight_unit: "kg", net_weight: 12200, net_weight_unit: "kg" }] };
  const result = runKyrqenAgentTools("Compare the weights in this packet", workspace);
  assert.equal((result.verifiedFacts.netGrossComparison as { netExceedsGross: boolean }).netExceedsGross, true);
  assert.equal((result.verifiedFacts.netGrossComparison as { differenceKg: number }).differenceKg, 200);
});

test("recognizes Incoterms and known port codes without claiming a contract breach", () => {
  const result = runKyrqenAgentTools("Review FOB freight collect from MYPKG to SGSIN", emptyWorkspace);
  assert.deepEqual(result.verifiedFacts.ports, [{ code: "MYPKG", name: "Port Klang", country: "Malaysia" }, { code: "SGSIN", name: "Singapore", country: "Singapore" }]);
  assert.match(result.localSummary, /Compare the contract/);
});

test("prepares a supplier correction draft from the pending workspace file", () => {
  const result = runKyrqenAgentTools("Write a WhatsApp message to the supplier", emptyWorkspace, "en");
  const draft = result.verifiedFacts.supplierCorrectionDraft as { fileName: string; sent: boolean; chat: string };
  assert.equal(draft.fileName, "friday_silambam_storybook.pdf");
  assert.equal(draft.sent, false);
  assert.match(draft.chat, /shipment_reference_or_tracking_number/);
});
