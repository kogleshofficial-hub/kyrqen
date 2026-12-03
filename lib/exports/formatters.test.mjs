import test from "node:test";
import assert from "node:assert/strict";
import { shipmentPacketToXml, shipmentPacketToEdifact } from "./formatters.ts";

const packet = {
  exported_at: "2026-12-03T00:00:00.000Z",
  shipment: {
    id: "123",
    reference: "KYR-001",
    shipper: "A & B Logistics",
    consignee: "Receiver <One>",
    cargo_description: "Steel + parts'?",
    container_numbers: ["MSCU1234566"],
    gross_weight: 500
  },
  containers: [{ container_number: "MSCU1234566", check_digit_valid: true }],
  documents: [{ document_type: "bill_of_lading", sha256: "abc" }]
};

test("XML export escapes values and includes source metadata", () => {
  const xml = shipmentPacketToXml(packet);
  assert.match(xml, /A &amp; B Logistics/);
  assert.match(xml, /Receiver &lt;One&gt;/);
  assert.match(xml, /MSCU1234566/);
  assert.match(xml, /sha256/);
});

test("EDIFACT export creates an IFTMIN D96A interchange with escaped data", () => {
  const edi = shipmentPacketToEdifact(packet);
  assert.match(edi, /UNH\+1\+IFTMIN:D:96A:UN'/);
  assert.match(edi, /UNB\+UNOC:3\+KYRQEN\+GENERIC/);
  assert.ok(edi.includes("A & B Logistics"));
  assert.ok(edi.includes("Steel ?+ parts?'??"));
  assert.match(edi, /UNT\+\d+\+1'/);
  assert.match(edi, /UNZ\+1\+KYR001'/);
});
