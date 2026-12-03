import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function signCronRequest(secret: string, timestamp: string, rawBody: string): string {
  return "sha256=" + createHmac("sha256", secret)
    .update(timestamp + "." + rawBody, "utf8")
    .digest("hex");
}

export function verifyCronRequest(
  secret: string,
  timestamp: string | null,
  signature: string | null,
  rawBody: string,
  nowMs = Date.now()
): boolean {
  if (!secret || !timestamp || !signature || !/^\d{10}$/.test(timestamp)) return false;
  if (!/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;

  const sentAt = Number(timestamp) * 1000;
  if (!Number.isFinite(sentAt) || Math.abs(nowMs - sentAt) > MAX_CLOCK_SKEW_MS) return false;

  const expected = Buffer.from(signCronRequest(secret, timestamp, rawBody), "utf8");
  const received = Buffer.from(signature.toLowerCase(), "utf8");
  return expected.length === received.length && timingSafeEqual(expected, received);
}
