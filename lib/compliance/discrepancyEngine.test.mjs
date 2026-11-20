import assert from "node:assert/strict";
import test from "node:test";
import { runShipmentDiscrepancyAudit } from "./discrepancyEngine.ts";

test("flags gross-weight variance above the configured 0.5 percent threshold", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { gross_weight: 18450, weight_unit: "kg" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { gross_weight: 18200, weight_unit: "kg" }
    }
  ]);

  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule_code, "CROSS_DOCUMENT_NUMERIC_VARIANCE");
  assert.equal(findings[0].field_key, "gross_weight");
  assert.equal(findings[0].severity, "warning");
  assert.match(findings[0].description, /above the configured 0.50% review tolerance/);
});

test("does not flag a variance at or below the configured tolerance", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { gross_weight: 1000 }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { gross_weight: 1004 }
    }
  ]);
  assert.equal(findings.length, 0);
});

test("flags impossible net weight greater than gross weight", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "packing_list",
      extracted_data: { gross_weight: 10, net_weight: 12, weight_unit: "kg" }
    }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule_code, "NET_WEIGHT_EXCEEDS_GROSS");
  assert.equal(findings[0].severity, "critical_review");
});

test("compares normalized party names without claiming legal identity resolution", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { shipper: "Acme & Sons Sdn. Bhd." }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "commercial_invoice",
      extracted_data: { shipper: "Different Exporter Limited" }
    }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule_code, "CROSS_DOCUMENT_PARTY_MISMATCH");
  assert.equal(findings[0].severity, "warning");
});


test("flags a container identifier mismatch between a Bill of Lading and Packing List", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "bl-1",
      document_type: "bill_of_lading",
      extracted_data: { container_numbers: ["MSCU5492810"] }
    },
    {
      id: "packing-1",
      document_type: "packing_list",
      extracted_data: { container_numbers: ["MSCU5492811"] }
    }
  ]);

  const finding = findings.find((item) => item.rule_code === "CROSS_DOCUMENT_CONTAINER_MISMATCH");
  assert.ok(finding);
  assert.equal(finding.severity, "critical_review");
  assert.equal(finding.field_key, "container_numbers");
});

test("does not flag matching container identifier sets", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "bl-2",
      document_type: "bill_of_lading",
      extracted_data: { container_numbers: ["MSCU5492810", "MSCU5492811"] }
    },
    {
      id: "packing-2",
      document_type: "packing_list",
      extracted_data: { container_numbers: ["MSCU5492811", "MSCU5492810"] }
    }
  ]);

  assert.equal(findings.some((item) => item.rule_code === "CROSS_DOCUMENT_CONTAINER_MISMATCH"), false);
});
