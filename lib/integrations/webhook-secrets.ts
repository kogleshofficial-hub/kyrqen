import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function encryptionKey(): Buffer {
  const value = process.env.KYRQEN_WEBHOOK_ENCRYPTION_KEY_HEX?.trim() ?? "";
  if (!/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error("KYRQEN_WEBHOOK_ENCRYPTION_KEY_HEX must be configured as a 32-byte hex secret.");
  }
  return Buffer.from(value, "hex");
}

export function createWebhookSecret(): string {
  return "kyrqen_whsec_" + randomBytes(32).toString("base64url");
}

export function encryptWebhookSecret(secret: string): {
  encrypted_secret: string;
  secret_iv: string;
  secret_auth_tag: string;
  secret_key_version: number;
} {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return {
    encrypted_secret: encrypted.toString("base64"),
    secret_iv: iv.toString("base64"),
    secret_auth_tag: cipher.getAuthTag().toString("base64"),
    secret_key_version: 1
  };
}

export function decryptWebhookSecret(input: {
  encrypted_secret: string;
  secret_iv: string;
  secret_auth_tag: string;
  secret_key_version: number;
}): string {
  if (input.secret_key_version !== 1) throw new Error("Unsupported webhook secret key version.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(input.secret_iv, "base64"));
  decipher.setAuthTag(Buffer.from(input.secret_auth_tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(input.encrypted_secret, "base64")),
    decipher.final()
  ]).toString("utf8");
}

export function signWebhookPayload(secret: string, timestamp: string, rawBody: string): string {
  return "sha256=" + createHmac("sha256", secret).update(timestamp + "." + rawBody, "utf8").digest("hex");
}

export function safeEqualText(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
