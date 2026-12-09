import assert from "node:assert/strict";
import test from "node:test";
import { compareEntityNames, normalizeEntityName } from "./entityMatching.ts";

test("normalizes equivalent legal suffix spellings without dropping the suffix", () => {
  assert.equal(
    normalizeEntityName("Global Trade Limited"),
    normalizeEntityName("GLOBAL TRADE LTD.")
  );
  assert.equal(
    normalizeEntityName("Acme Sendirian Berhad"),
    normalizeEntityName("ACME SDN. BHD.")
  );
});

test("classifies a close company-name spelling as a likely variant, not an identity match", () => {
  const result = compareEntityNames("Global Trade Ltd", "Global Trading Limited");
  assert.equal(result.exact, false);
  assert.equal(result.likelyVariant, true);
  assert.ok(result.similarity >= 72 && result.similarity < 100);
});

test("does not collapse different legal forms into an exact match", () => {
  const result = compareEntityNames("Acme Limited", "Acme Incorporated");
  assert.equal(result.exact, false);
  assert.equal(result.likelyVariant, false);
});

test("does not classify clearly different entities as near matches", () => {
  const result = compareEntityNames("Global Trade Limited", "Pacific Machinery Inc");
  assert.equal(result.likelyVariant, false);
  assert.ok(result.similarity < 72);
});

test("normalizes accents and punctuation consistently", () => {
  assert.equal(
    normalizeEntityName("Málaga Trading Group"),
    normalizeEntityName("Malaga Trading Group")
  );
});
