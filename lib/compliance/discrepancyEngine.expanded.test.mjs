import assert from "node:assert/strict";
import test from "node:test";
import { runShipmentDiscrepancyAudit } from "./discrepancyEngine.ts";


test("flags route-code mismatches across source documents", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { origin_unlocode: "MYPKG", destination_unlocode: "SGSIN" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "commercial_invoice",
      extracted_data: { origin_unlocode: "MYTPP", destination_unlocode: "SGSIN" }
    }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule_code, "CROSS_DOCUMENT_UNLOCODE_MISMATCH");
  assert.equal(findings[0].field_key, "origin_unlocode");
});

test("flags Incoterm code differences across source documents", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: { trade_terms: "CIF Singapore, Incoterms 2020" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "bill_of_lading",
      extracted_data: { incoterms: "FOB" }
    }
  ]);
  assert.ok(findings.some((finding) => finding.rule_code === "CROSS_DOCUMENT_INCOTERM_MISMATCH"));
});

test("flags differing HS-code sets as a review signal", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: { hs_codes: ["8542.31.00", "8471.30"] }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { hs_codes: ["8542.31.00"] }
    }
  ]);
  assert.ok(findings.some((finding) => finding.rule_code === "CROSS_DOCUMENT_HS_CODE_SET_MISMATCH"));
});

test("flags container identifier set mismatches across B/L and packing list", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { container_numbers: ["MSKU1234567", "TGHU7654321"] }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { container_numbers: ["MSKU1234567"] }
    }
  ]);
  assert.ok(findings.some((finding) => finding.rule_code === "CROSS_DOCUMENT_CONTAINER_SET_MISMATCH"));
});

test("aggregates split packing lists only when container partitions are disjoint and complete", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: {
        container_numbers: ["MSKU1234567", "TGHU7654321"],
        gross_weight: 10000,
        weight_unit: "kg",
        package_count: 100
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: {
        container_numbers: ["MSKU1234567"],
        gross_weight: 5200,
        weight_unit: "kg",
        package_count: 52
      }
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      document_type: "packing_list",
      extracted_data: {
        container_numbers: ["TGHU7654321"],
        gross_weight: 4800,
        weight_unit: "kg",
        package_count: 48
      }
    }
  ]);
  assert.equal(findings.some((finding) => finding.rule_code === "SPLIT_SHIPMENT_AGGREGATE_VARIANCE"), false);
});

test("flags overlap rather than double-counting split packing-list partitions", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { container_numbers: ["MSKU1234567", "TGHU7654321"], gross_weight: 10000, weight_unit: "kg" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { container_numbers: ["MSKU1234567"], gross_weight: 5200, weight_unit: "kg" }
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      document_type: "packing_list",
      extracted_data: { container_numbers: ["MSKU1234567", "TGHU7654321"], gross_weight: 10000, weight_unit: "kg" }
    }
  ]);
  assert.ok(findings.some((finding) => finding.rule_code === "SPLIT_PACKING_LIST_CONTAINER_OVERLAP"));
  assert.equal(findings.some((finding) => finding.rule_code === "SPLIT_SHIPMENT_AGGREGATE_VARIANCE"), false);
});
