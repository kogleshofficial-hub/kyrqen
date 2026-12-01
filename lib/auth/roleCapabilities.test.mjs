import assert from "node:assert/strict";
import test from "node:test";
import { hasKyrqenCapability } from "./roleCapabilities.ts";

test("junior clerks can upload and propose, but cannot decide or commit", () => {
  assert.equal(hasKyrqenCapability("junior_clerk", "upload_packets"), true);
  assert.equal(hasKyrqenCapability("junior_clerk", "propose_corrections"), true);
  assert.equal(hasKyrqenCapability("junior_clerk", "flag_discrepancies"), true);
  assert.equal(hasKyrqenCapability("junior_clerk", "decide_corrections"), false);
  assert.equal(hasKyrqenCapability("junior_clerk", "resolve_discrepancies"), false);
  assert.equal(hasKyrqenCapability("junior_clerk", "approve_shipments"), false);
  assert.equal(hasKyrqenCapability("junior_clerk", "manage_workspace"), false);
});

test("senior operators can verify and commit shipment drafts", () => {
  for (const capability of [
    "upload_packets",
    "propose_corrections",
    "decide_corrections",
    "resolve_discrepancies",
    "approve_shipments",
    "manage_intake_links",
    "link_supporting_documents"
  ]) {
    assert.equal(hasKyrqenCapability("senior_operator", capability), true, capability);
  }
  assert.equal(hasKyrqenCapability("senior_operator", "manage_workspace"), false);
});

test("organization administrators receive administrative and operational capabilities", () => {
  assert.equal(hasKyrqenCapability("org_admin", "manage_workspace"), true);
  assert.equal(hasKyrqenCapability("org_admin", "approve_shipments"), true);
  assert.equal(hasKyrqenCapability("org_admin", "manage_intake_links"), true);
});

test("auditors have read-only access to workspace records and audit history", () => {
  for (const role of ["auditor", "compliance_auditor"]) {
    assert.equal(hasKyrqenCapability(role, "read_workspace"), true);
    assert.equal(hasKyrqenCapability(role, "read_audit"), true);
    assert.equal(hasKyrqenCapability(role, "upload_packets"), false);
    assert.equal(hasKyrqenCapability(role, "approve_shipments"), false);
    assert.equal(hasKyrqenCapability(role, "decide_corrections"), false);
  }
});

test("unknown and missing roles fail closed", () => {
  assert.equal(hasKyrqenCapability("unknown", "read_workspace"), false);
  assert.equal(hasKyrqenCapability(null, "upload_packets"), false);
  assert.equal(hasKyrqenCapability(undefined, "approve_shipments"), false);
});
