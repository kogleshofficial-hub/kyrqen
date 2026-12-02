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
  assert.equal(findings[0].rule_code, "CROSS_DOCUMENT_WEIGHT_VARIANCE");
  assert.equal(findings[0].field_key, "gross_weight");
  assert.equal(findings[0].severity, "warning");
  assert.match(findings[0].description, /exceeds 5 kg or 0.50%/);
});

test("does not flag a variance at or below the configured tolerance", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { gross_weight: 1000, weight_unit: "kg" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { gross_weight: 1004, weight_unit: "kg" }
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


test("flags a gross-weight difference above 5 kg even when the percentage is below 0.5%", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { gross_weight: 10000, weight_unit: "kg" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { gross_weight: 10006, weight_unit: "kg" }
    }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule_code, "CROSS_DOCUMENT_WEIGHT_VARIANCE");
  assert.match(findings[0].description, /6.00 kg/);
});

test("normalizes different weight units to kilograms before comparison", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { gross_weight: 1000, weight_unit: "kg" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { gross_weight: 2204.62, weight_unit: "lb" }
    }
  ]);
  assert.equal(findings.length, 0);
});

test("does not flag party names whose fuzzy similarity is at least 85 percent", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { shipper: "ACME GLOBAL" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "commercial_invoice",
      extracted_data: { shipper: "ACME GLOBL" }
    }
  ]);
  assert.equal(findings.length, 0);
});

test("flags CIF or CFR on an invoice when the bill of lading says freight collect", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: { incoterms: "CIF" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "bill_of_lading",
      extracted_data: { freight_payment_terms: "collect" }
    }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule_code, "INCOTERM_FREIGHT_TERM_CONFLICT");
  assert.equal(findings[0].severity, "warning");
});


test("flags every package-count difference even below the percentage tolerance", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { package_count: 1000 }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { package_count: 1001 }
    }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].field_key, "package_count");
  assert.equal(findings[0].severity, "warning");
});

test("compares net and gross weight in kilograms when source units differ", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "packing_list",
      extracted_data: {
        gross_weight: 5000,
        weight_unit: "kg",
        net_weight: 11000,
        net_weight_unit: "lb"
      }
    }
  ]);
  assert.equal(findings.length, 0);
});

test("flags net weight greater than gross after unit normalization", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "packing_list",
      extracted_data: {
        gross_weight: 5,
        weight_unit: "mt",
        net_weight: 6000,
        net_weight_unit: "kg"
      }
    }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule_code, "NET_WEIGHT_EXCEEDS_GROSS");
});


test("compares declared values only when the source currency is compatible", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: {
        shipment_reference: "JOB-100",
        declared_value: 12000,
        declared_currency: "USD"
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "bill_of_lading",
      extracted_data: {
        shipment_reference: "JOB-100",
        declared_value: 11800,
        declared_currency: "USD"
      }
    }
  ]);
  const finding = findings.find((item) => item.rule_code === "CROSS_DOCUMENT_DECLARED_VALUE_VARIANCE");
  assert.ok(finding);
  assert.equal(finding.field_key, "declared_value");
  assert.match(finding.description, /200.00 USD/);
});

test("blocks monetary comparison and raises a critical review when currencies differ", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: {
        shipment_reference: "JOB-100",
        declared_value: 12000,
        declared_currency: "USD"
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "bill_of_lading",
      extracted_data: {
        shipment_reference: "JOB-100",
        declared_value: 11800,
        declared_currency: "MYR"
      }
    }
  ]);
  assert.equal(findings.filter((item) => item.rule_code === "CROSS_DOCUMENT_DECLARED_VALUE_VARIANCE").length, 0);
  const currencyFinding = findings.find((item) => item.rule_code === "CROSS_DOCUMENT_CURRENCY_MISMATCH");
  assert.ok(currencyFinding);
  assert.equal(currencyFinding.severity, "critical_review");
});

test("flags Incoterms disagreement between a commercial invoice and bill of lading", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: {
        shipment_reference: "JOB-100",
        incoterms: "FOB"
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "bill_of_lading",
      extracted_data: {
        shipment_reference: "JOB-100",
        trade_terms: "CIF"
      }
    }
  ]);
  const finding = findings.find((item) => item.rule_code === "CROSS_DOCUMENT_INCOTERM_MISMATCH");
  assert.ok(finding);
  assert.equal(finding.field_key, "incoterms");
  assert.match(finding.description, /FOB/);
  assert.match(finding.description, /CIF/);
});

test("does not reconcile unrelated split-shipment documents with conflicting references", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: {
        shipment_reference: "JOB-100",
        declared_value: 12000,
        declared_currency: "USD",
        incoterms: "FOB"
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "bill_of_lading",
      extracted_data: {
        shipment_reference: "JOB-200",
        declared_value: 11800,
        declared_currency: "USD",
        incoterms: "CIF"
      }
    }
  ]);
  assert.equal(findings.length, 0);
});


test("reconciles air-waybill cargo against a packing list", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "air_waybill",
      extracted_data: {
        shipment_reference: "AIR-100",
        gross_weight: 500,
        weight_unit: "kg",
        package_count: 20
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: {
        shipment_reference: "AIR-100",
        gross_weight: 620,
        weight_unit: "kg",
        package_count: 20
      }
    }
  ]);
  const finding = findings.find((item) =>
    item.rule_code === "CROSS_DOCUMENT_WEIGHT_VARIANCE" && item.field_key === "gross_weight"
  );
  assert.ok(finding);
  assert.match(finding.description, /120.00 kg/);
});

test("does not compare aggregate cargo totals when container coverage is partial", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: {
        shipment_reference: "SEA-200",
        container_numbers: ["CSQU3054383", "MSKU4829103"],
        gross_weight: 30000,
        weight_unit: "kg"
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: {
        shipment_reference: "SEA-200",
        container_numbers: ["CSQU3054383"],
        gross_weight: 15000,
        weight_unit: "kg"
      }
    }
  ]);
  assert.equal(findings.some((item) => item.rule_code === "CROSS_DOCUMENT_WEIGHT_VARIANCE"), false);
  const scope = findings.find((item) => item.rule_code === "CROSS_DOCUMENT_CONTAINER_SCOPE_PARTIAL");
  assert.ok(scope);
  assert.equal(scope.severity, "warning");
});

test("does not compare aggregates for non-overlapping container groups", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: {
        shipment_reference: "SEA-300",
        container_numbers: ["CSQU3054383"],
        gross_weight: 10000,
        weight_unit: "kg"
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: {
        shipment_reference: "SEA-300",
        container_numbers: ["MSKU4829103"],
        gross_weight: 5000,
        weight_unit: "kg"
      }
    }
  ]);
  assert.equal(findings.some((item) => item.rule_code === "CROSS_DOCUMENT_WEIGHT_VARIANCE"), false);
  assert.equal(findings.some((item) => item.rule_code === "CROSS_DOCUMENT_CONTAINER_SCOPE_PARTIAL"), false);
});


test("reconciles all requested freight fields across an air and road document pair", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "air_waybill",
      extracted_data: {
        shipment_reference: "MULTI-900",
        shipper: "North Export Sdn Bhd",
        consignee: "Harbour Import Sdn Bhd",
        gross_weight: 1200,
        weight_unit: "kg",
        net_weight: 950,
        net_weight_unit: "kg",
        package_count: 100,
        measurement_cbm: 15.2,
        declared_value: 8000,
        declared_currency: "USD",
        incoterms: "FOB"
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "delivery_order",
      extracted_data: {
        shipment_reference: "MULTI-900",
        shipper: "Other Exporter Limited",
        consignee: "Different Importer Limited",
        gross_weight: 1100,
        weight_unit: "kg",
        net_weight: 950,
        net_weight_unit: "kg",
        package_count: 98,
        measurement_cbm: 14.8,
        declared_value: 7000,
        declared_currency: "SGD",
        incoterms: "CIF"
      }
    }
  ]);

  const rules = new Set(findings.map((finding) => finding.rule_code + ":" + finding.field_key));
  assert.ok(rules.has("CROSS_DOCUMENT_WEIGHT_VARIANCE:gross_weight"));
  assert.ok(rules.has("CROSS_DOCUMENT_NUMERIC_VARIANCE:package_count"));
  assert.ok(rules.has("CROSS_DOCUMENT_NUMERIC_VARIANCE:measurement_cbm"));
  assert.ok(rules.has("CROSS_DOCUMENT_CURRENCY_MISMATCH:declared_currency"));
  assert.ok(rules.has("CROSS_DOCUMENT_INCOTERM_MISMATCH:incoterms"));
  assert.ok(rules.has("CROSS_DOCUMENT_PARTY_MISMATCH:shipper"));
  assert.ok(rules.has("CROSS_DOCUMENT_PARTY_MISMATCH:consignee"));
  assert.equal(rules.has("CROSS_DOCUMENT_WEIGHT_VARIANCE:net_weight"), false);
});

test("compares values across a road consignment note and delivery order when packet references match", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "consignment_note",
      extracted_data: {
        shipment_reference: "ROAD-700",
        gross_weight: 850,
        weight_unit: "kg",
        package_count: 40,
        measurement_cbm: 6.2
      }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "delivery_order",
      extracted_data: {
        shipment_reference: "ROAD-700",
        gross_weight: 900,
        weight_unit: "kg",
        package_count: 40,
        measurement_cbm: 6.2
      }
    }
  ]);
  assert.equal(
    findings.filter((finding) => finding.rule_code === "CROSS_DOCUMENT_WEIGHT_VARIANCE").length,
    1
  );
  assert.equal(findings.some((finding) => finding.field_key === "package_count"), false);
  assert.equal(findings.some((finding) => finding.field_key === "measurement_cbm"), false);
});
