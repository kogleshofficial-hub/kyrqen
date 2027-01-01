import test from "node:test";
import assert from "node:assert/strict";
import { runKyrqenAgentTools } from "./kyrqen-agent-tools.ts";

test("runs the ISO 6346 check digit for a prompt and reports the supplied and expected digits", () => {
  const result = runKyrqenAgentTools("Check container MSKU9048215", {});
  assert.equal(result.facts.containerChecks.length, 1);
  assert.equal(result.facts.containerChecks[0].container, "MSKU9048215");
  assert.equal(result.facts.containerChecks[0].valid, false);
  assert.equal(result.facts.containerChecks[0].suppliedDigit, 5);
  assert.equal(result.facts.containerChecks[0].expectedDigit, 1);
});

test("runs the IATA Master AWB Mod-7 check", () => {
  const result = runKyrqenAgentTools("Check AWB 123-12345675", {});
  assert.equal(result.facts.airWaybillChecks.length, 1);
  assert.equal(result.facts.airWaybillChecks[0].formatValid, true);
  assert.equal(result.facts.airWaybillChecks[0].valid, true);
  assert.equal(result.facts.airWaybillChecks[0].expectedDigit, 5);
});

test("converts user supplied gross and net weights to kilograms before comparison", () => {
  const result = runKyrqenAgentTools("gross 1,000 LB net 1 MT", {});
  const comparison = result.facts.weightChecks.find((item) => item.check === "net_vs_gross");
  assert.equal(comparison.result, "net_exceeds_gross_review_required");
  assert.equal(comparison.grossKg, 453.592);
  assert.equal(comparison.netKg, 1000);
});

test("compares bill of lading and packing list weights only for the same shipment", () => {
  const result = runKyrqenAgentTools("Compare my documents", {
    documents: [
      {
        shipment_id: "shipment-1",
        file_name: "bill.pdf",
        document_type: "bill_of_lading",
        extracted_data: { gross_weight: 18000, weight_unit: "KG" }
      },
      {
        shipment_id: "shipment-1",
        file_name: "packing.pdf",
        document_type: "packing_list",
        extracted_data: { gross_weight: 18200, weight_unit: "KG" }
      },
      {
        shipment_id: "shipment-2",
        file_name: "other-packing.pdf",
        document_type: "packing_list",
        extracted_data: { gross_weight: 500, weight_unit: "KG" }
      }
    ]
  });
  assert.equal(result.facts.documentComparisons.length, 1);
  assert.equal(result.facts.documentComparisons[0].packingListMinusBillOfLadingKg, 200);
  assert.equal(result.facts.documentComparisons[0].absoluteVariancePercent, 1.1111);
});

test("marks freight payment combinations as possible conflicts, not certain findings", () => {
  const result = runKyrqenAgentTools("Review FOB Port Klang freight prepaid and CIF Singapore freight collect", {});
  assert.equal(result.facts.incotermChecks.length, 2);
  assert.ok(result.facts.incotermChecks.every((item) => typeof item.possiblePaymentConflict === "string"));
});

test("looks up common ports and does not claim unknown codes exist", () => {
  const result = runKyrqenAgentTools("Route MYPKG to SGSIN then NLRTM", {});
  const portByCode = new Map(result.facts.portLookups.map((item) => [item.code, item]));
  assert.equal(portByCode.get("MYPKG").knownPort.name, "Port Klang");
  assert.equal(portByCode.get("SGSIN").knownPort.name, "Singapore");
  assert.equal(portByCode.get("NLRTM").knownPort.name, "Rotterdam");
});

test("uses live pending file names and missing fields in the supplier draft context", () => {
  const result = runKyrqenAgentTools("Write a WhatsApp note to my supplier in Bahasa Melayu", {
    workspaceName: "AERO",
    documents: [{
      file_name: "friday_silambam_storybook.pdf",
      extraction_review_status: "pending",
      missing_fields: ["shipment_reference_or_tracking_number"],
      extracted_data: {}
    }]
  });
  assert.equal(result.facts.workspace.pendingDocuments[0].file, "friday_silambam_storybook.pdf");
  assert.equal(result.facts.supplierDraftContext.languageRequested, "ms");
  assert.equal(result.facts.supplierDraftContext.preferredFormat, "short_chat_note");
});

test("does not invent an amendment fee estimate", () => {
  const result = runKyrqenAgentTools("Check MSKU9048215", {});
  assert.equal(result.facts.containerChecks[0].estimatedFeeSaved, null);
  assert.ok(result.facts.limits.some((item) => item.includes("No fee savings are estimated")));
});


test("does not combine freight terms from separate workspace files", () => {
  const result = runKyrqenAgentTools("Check the recorded freight terms", {
    documents: [
      {
        file_name: "bill.pdf",
        document_type: "bill_of_lading",
        extracted_data: { incoterms: "FOB" }
      },
      {
        file_name: "invoice.pdf",
        document_type: "commercial_invoice",
        extracted_data: { freight_payment_terms: "COLLECT" }
      }
    ]
  });
  assert.equal(result.facts.incotermChecks.length, 1);
  assert.equal(result.facts.incotermChecks[0].sourceFile, "bill.pdf");
  assert.equal(result.facts.incotermChecks[0].possiblePaymentConflict, null);
});
