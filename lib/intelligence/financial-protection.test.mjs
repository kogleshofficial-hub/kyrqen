import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDiscrepancyEmailDraft,
  findAmendmentDifferences,
  freeTimeStagesDue,
  normalizeRiskValue,
  parseCsv,
  rankTariffCandidates
} from "./financial-protection.ts";
import { runCustomsPreflight } from "./customs-preflight.ts";

const tariff = (override = {}) => ({
  jurisdiction: "MY",
  tariff_code: "8504409000",
  description: "Static converters for electrical power supply units",
  duty_rate: null,
  duty_type: "unknown",
  currency: null,
  effective_from: "2025-01-01",
  effective_until: null,
  source_name: "Licensed MY tariff file",
  source_url: "https://tariff.example.test/my",
  source_version: "2025.1",
  ...override
});

test("normalizeRiskValue removes punctuation, normalizes ampersands and accents", () => {
  assert.equal(normalizeRiskValue("Café & Sons, S.A."), "CAFE AND SONS S A");
});

test("parseCsv preserves escaped quotes and embedded newlines", () => {
  const rows = parseCsv('code,description\r\n"123456","Valve, brass ""industrial""\nfor water"\r\n');
  assert.deepEqual(rows, [
    ["code", "description"],
    ["123456", 'Valve, brass "industrial"\nfor water']
  ]);
});

test("parseCsv rejects unterminated quoted cells", () => {
  assert.throws(() => parseCsv('code,description\n"123456","unfinished'), /unterminated/i);
});

test("tariff ranker limits suggestions to current jurisdiction and valid dates", () => {
  const candidates = [
    tariff(),
    tariff({ tariff_code: "8517620000", description: "Network communications apparatus" }),
    tariff({ tariff_code: "8504401000", description: "Static converters for electrical power supply", jurisdiction: "SG" }),
    tariff({ tariff_code: "8504402000", description: "Static converters for electrical power supply", effective_until: "2025-12-31" })
  ];
  const results = rankTariffCandidates(
    "Static converter electrical power supply",
    candidates,
    "MY",
    new Date("2026-12-02T00:00:00Z")
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].tariff_code, "8504409000");
  assert.ok(results[0].relevance_score > 50);
  assert.match(results[0].score_disclaimer, /not a probability/i);
});

test("tariff ranker returns no result for blank or non-matching descriptions", () => {
  assert.deepEqual(rankTariffCandidates("", [tariff()], "MY"), []);
  assert.deepEqual(rankTariffCandidates("fresh apples", [tariff()], "MY"), []);
});

test("amendment generator cites exact source document page, line, snippet and box when stored", () => {
  const documents = [
    {
      id: "doc-1",
      fileName: "Bill-of-Lading.pdf",
      documentType: "bill_of_lading",
      extractedData: { gross_weight: 1250, weight_unit: "kg" },
      fieldEvidence: {
        gross_weight: {
          source_line: "GROSS WEIGHT: 1,250 KG",
          line_number: 18,
          page_number: 2,
          bounding_box: { x: 0.1, y: 0.2, width: 0.3, height: 0.04 }
        }
      }
    },
    {
      id: "doc-2",
      fileName: "Packing-List.pdf",
      documentType: "packing_list",
      extractedData: { gross_weight: 1520, weight_unit: "kg" },
      fieldEvidence: {
        gross_weight: {
          source_line: "TOTAL GROSS: 1,520 KG",
          line_number: 9,
          page_number: 1
        }
      }
    }
  ];
  const difference = findAmendmentDifferences(documents);
  assert.equal(difference.length, 1);
  assert.equal(difference[0].field, "gross_weight");
  const draft = buildDiscrepancyEmailDraft({ shipmentReference: "KQ-204", documents });
  assert.match(draft.subject, /KQ-204/);
  assert.match(draft.body, /Bill-of-Lading\.pdf/);
  assert.match(draft.body, /page 2, line 18/);
  assert.match(draft.body, /GROSS WEIGHT: 1,250 KG/);
  assert.match(draft.body, /Packing-List\.pdf/);
  assert.match(draft.body, /page 1, line 9/);
  assert.match(draft.body, /unsent draft/i);
});

test("amendment generator does not invent page or line references", () => {
  const draft = buildDiscrepancyEmailDraft({
    documents: [
      { id: "1", fileName: "Invoice.pdf", documentType: "commercial_invoice", extractedData: { shipper: "A" }, fieldEvidence: {} },
      { id: "2", fileName: "Bill.pdf", documentType: "bill_of_lading", extractedData: { shipper: "B" }, fieldEvidence: {} }
    ]
  });
  assert.match(draft.body, /no page\/line locator was stored/);
  assert.equal(draft.differences.length, 1);
});

test("free-time stages account for missed scheduler windows without inventing timing", () => {
  const now = new Date("2026-12-02T00:00:00Z");
  assert.deepEqual(freeTimeStagesDue("2026-12-04T00:00:00Z", now), ["48h"]);
  assert.deepEqual(freeTimeStagesDue("2026-12-03T00:00:00Z", now), ["48h", "24h"]);
  assert.deepEqual(freeTimeStagesDue("2026-12-01T00:00:00Z", now), ["48h", "24h", "charge_started"]);
  assert.deepEqual(freeTimeStagesDue("not-a-date", now), []);
});

test("customs preflight identifies vague phrases and missing document essentials", () => {
  const result = runCustomsPreflight({ cargoDescription: "general merchandise" });
  const codes = new Set(result.findings.map((finding) => finding.code));
  assert.ok(codes.has("CARGO_DESCRIPTION_VAGUE"));
  assert.ok(codes.has("DESTINATION_NOT_IDENTIFIED"));
  assert.ok(codes.has("SHIPPER_MISSING"));
  assert.ok(codes.has("CONSIGNEE_MISSING"));
  assert.ok(codes.has("HS_CODE_MISSING"));
  assert.ok(codes.has("SANCTIONS_DATA_NOT_CONFIGURED"));
  assert.equal(result.engineVersion, "2.0.0");
});

test("exact sanctions list matches become potential-match holds with source provenance", () => {
  const result = runCustomsPreflight({
    cargoDescription: "Industrial hydraulic pump model HX-20",
    countryOfOrigin: "MY",
    destinationCountry: "US",
    shipper: "Acme Holdings Ltd",
    consignee: "North Harbor Imports",
    originPort: "Port Klang",
    destinationPort: "Los Angeles",
    vessel: "MV Meridian",
    grossWeight: 250,
    packageCount: 10,
    declaredValue: 12000,
    declaredCurrency: "USD",
    hsCodes: ["841350"],
    incoterms: "FOB",
    freightPaymentTerms: "collect",
    riskRules: [{
      id: "rule-1",
      subject_type: "entity",
      rule_kind: "sanctions",
      match_value: "ACME HOLDINGS LTD",
      normalized_value: "ACME HOLDINGS LTD",
      jurisdiction: "OFAC",
      source_name: "Authorized screening dataset",
      source_url: "https://source.example.test/list.xml",
      source_version: "2026-12-01",
      source_updated_at: "2026-12-01T00:00:00.000Z",
      active: true
    }]
  });
  const finding = result.findings.find((item) => item.code === "SANCTIONS_POTENTIAL_MATCH");
  assert.ok(finding);
  assert.equal(finding.severity, "critical");
  assert.equal(finding.source?.sourceName, "Authorized screening dataset");
  assert.equal(result.status, "HOLD");
  assert.match(finding.message, /unverified potential match/i);
});

test("inactive risk rules are ignored and do not create a sanctions match", () => {
  const result = runCustomsPreflight({
    shipper: "Example Trading Ltd",
    riskRules: [{
      id: "rule-disabled",
      subject_type: "entity",
      rule_kind: "sanctions",
      match_value: "Example Trading Ltd",
      normalized_value: "EXAMPLE TRADING LTD",
      jurisdiction: "UN",
      source_name: "Inactive rule",
      source_url: null,
      source_version: "old",
      source_updated_at: null,
      active: false
    }]
  });
  assert.equal(result.findings.some((item) => item.code === "SANCTIONS_POTENTIAL_MATCH"), false);
});

test("amendment generator covers additional container, notify-party and package discrepancies", () => {
  const documents = [
    {
      id: "doc-1",
      fileName: "Bill.pdf",
      documentType: "bill_of_lading",
      extractedData: {
        notify_party: "Acme Logistics",
        seal_numbers: ["SEAL-100"],
        package_count: 10,
        package_unit: "cartons"
      },
      fieldEvidence: {}
    },
    {
      id: "doc-2",
      fileName: "Packing.pdf",
      documentType: "packing_list",
      extractedData: {
        notify_party: "Acme Logistics Malaysia",
        seal_numbers: ["SEAL-101"],
        package_count: 12,
        package_unit: "cartons"
      },
      fieldEvidence: {}
    }
  ];

  const differences = findAmendmentDifferences(documents);
  const fields = new Set(differences.map((difference) => difference.field));
  assert.ok(fields.has("notify_party"));
  assert.ok(fields.has("seal_numbers"));
  assert.ok(fields.has("package_count"));
});
