import assert from "node:assert/strict";
import test from "node:test";
import { signCronRequest, verifyCronRequest } from "./cron-auth.ts";

const secret = "test-only-secret-with-sufficient-entropy";
const timestamp = "1796298000";
const nowMs = Number(timestamp) * 1000;
const body = "{}";

test("verifies a correctly signed timestamp and exact raw body", () => {
  const signature = signCronRequest(secret, timestamp, body);
  assert.equal(verifyCronRequest(secret, timestamp, signature, body, nowMs), true);
});

test("rejects a modified body or a different secret", () => {
  const signature = signCronRequest(secret, timestamp, body);
  assert.equal(verifyCronRequest(secret, timestamp, signature, "{"x":1}", nowMs), false);
  assert.equal(verifyCronRequest("another-secret", timestamp, signature, body, nowMs), false);
});

test("rejects malformed, stale and future timestamps", () => {
  const signature = signCronRequest(secret, timestamp, body);
  assert.equal(verifyCronRequest(secret, "not-a-time", signature, body, nowMs), false);
  assert.equal(verifyCronRequest(secret, timestamp, signature, body, nowMs + 300001), false);
  assert.equal(verifyCronRequest(secret, timestamp, signature, body, nowMs - 300001), false);
});

test("rejects malformed signatures", () => {
  assert.equal(verifyCronRequest(secret, timestamp, "sha256=1234", body, nowMs), false);
  assert.equal(verifyCronRequest(secret, null, null, body, nowMs), false);
});
