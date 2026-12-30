import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeWorkspaceSearchTerm,
  workspaceIlikePattern
} from "./workspaceSearch.ts";

test("accepts bounded English and multilingual workspace search terms", () => {
  assert.equal(normalizeWorkspaceSearchTerm("BL-2026-001"), "BL-2026-001");
  assert.equal(normalizeWorkspaceSearchTerm("Port Klang"), "Port Klang");
  assert.equal(normalizeWorkspaceSearchTerm("货柜号码"), "货柜号码");
});

test("rejects short, oversized and filter-grammar search terms", () => {
  assert.equal(normalizeWorkspaceSearchTerm("A"), null);
  assert.equal(normalizeWorkspaceSearchTerm("x".repeat(81)), null);
  assert.equal(normalizeWorkspaceSearchTerm("a,b"), null);
  assert.equal(normalizeWorkspaceSearchTerm("a(b)"), null);
  assert.equal(normalizeWorkspaceSearchTerm("a%"), null);
  assert.equal(normalizeWorkspaceSearchTerm("a\\b"), null);
});

test("creates a bounded contains pattern without exposing raw filter syntax", () => {
  assert.equal(workspaceIlikePattern("BL-2026-001"), "%BL-2026-001%");
  assert.equal(workspaceIlikePattern("a_b"), "%a\\_b%");
});
