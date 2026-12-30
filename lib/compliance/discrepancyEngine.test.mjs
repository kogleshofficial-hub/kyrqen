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


test("reports a signed gross-weight delta in source-document order", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { gross_weight: 18450, weight_unit: "kg" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "packing_list",
      extracted_data: { gross_weight: 18330, weight_unit: "kg" }
    }
  ]);
  assert.equal(findings.length, 1);
  assert.match(findings[0].description, /signed delta of -120\.00 kg/i);
  assert.deepEqual(findings[0].observed_values.delta, {
    value: -120,
    direction: "right_minus_left",
    unit: "kg (normalized)"
  });
});

test("compares declared values only when both documents state the same currency", () => {
  const sameCurrency = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: { declared_value: 142800, declared_currency: "USD" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "customs_declaration",
      extracted_data: { declared_value: 140000, declared_currency: "USD" }
    }
  ]);
  assert.equal(sameCurrency.some((item) => item.rule_code === "CROSS_DOCUMENT_DECLARED_VALUE_VARIANCE"), true);

  const differentCurrency = runShipmentDiscrepancyAudit([
    {
      id: "33333333-3333-4333-8333-333333333333",
      document_type: "commercial_invoice",
      extracted_data: { declared_value: 142800, declared_currency: "USD" }
    },
    {
      id: "44444444-4444-4444-8444-444444444444",
      document_type: "customs_declaration",
      extracted_data: { declared_value: 140000, declared_currency: "MYR" }
    }
  ]);
  assert.equal(differentCurrency.some((item) => item.rule_code === "CROSS_DOCUMENT_CURRENCY_MISMATCH"), true);
  assert.equal(differentCurrency.some((item) => item.rule_code === "CROSS_DOCUMENT_DECLARED_VALUE_VARIANCE"), false);
});

test("flags explicit Incoterm conflicts across distinct document types", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "commercial_invoice",
      extracted_data: { incoterms: "FOB Port Klang" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "customs_declaration",
      extracted_data: { trade_terms: "CIF Singapore" }
    }
  ]);
  assert.equal(findings.filter((item) => item.rule_code === "CROSS_DOCUMENT_INCOTERM_MISMATCH").length, 1);
});

test("compares Certificate of Origin manufacturer against Bill of Lading shipper", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { shipper: "Acme Export Sdn Bhd" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "certificate_of_origin",
      extracted_data: { document_specific_fields: { manufacturer_name: "Different Manufacturer Ltd" } }
    }
  ]);
  assert.equal(findings.some((item) => item.rule_code === "CROSS_DOCUMENT_PARTY_MISMATCH"), true);
});


test("compares package counts across road and air freight document pairings", () => {
  const pairs = [
    ["bill_of_lading", "consignment_note"],
    ["bill_of_lading", "air_waybill"],
    ["packing_list", "consignment_note"],
    ["packing_list", "air_waybill"],
    ["air_waybill", "consignment_note"]
  ];

  for (const [leftType, rightType] of pairs) {
    const findings = runShipmentDiscrepancyAudit([
      {
        id: "11111111-1111-4111-8111-111111111111",
        document_type: leftType,
        extracted_data: { package_count: 48 }
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        document_type: rightType,
        extracted_data: { package_count: 50 }
      }
    ]);
    assert.equal(findings.length, 1, leftType + " vs " + rightType);
    assert.equal(findings[0].rule_code, "CROSS_DOCUMENT_NUMERIC_VARIANCE");
    assert.equal(findings[0].field_key, "package_count");
  }
});

test("normalizes gross weights when comparing a bill of lading with a road consignment note", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "bill_of_lading",
      extracted_data: { gross_weight: 1.5, weight_unit: "mt" }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "consignment_note",
      extracted_data: { gross_weight: 1400, weight_unit: "kg" }
    }
  ]);

  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule_code, "CROSS_DOCUMENT_WEIGHT_VARIANCE");
  assert.equal(findings[0].field_key, "gross_weight");
  assert.match(findings[0].description, /100\.00 kg/);
});

test("does not invent road or air freight mismatches when a paired field is missing", () => {
  const findings = runShipmentDiscrepancyAudit([
    {
      id: "11111111-1111-4111-8111-111111111111",
      document_type: "air_waybill",
      extracted_data: { package_count: 48 }
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      document_type: "consignment_note",
      extracted_data: { gross_weight: 1400, weight_unit: "kg" }
    }
  ]);

  assert.equal(findings.length, 0);
});
