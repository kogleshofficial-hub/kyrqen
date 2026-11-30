import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent, request as httpsRequest } from "node:https";
import type { LookupFunction } from "node:dns";

export type PublicWebhookTarget = {
  url: URL;
  address: { address: string; family: number };
};

function isPublicIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a,b,c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 0 || b === 2 || b === 168)) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 198 && (b === 18 || b === 19 || b === 51)) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

function isPublicIpv6(address: string): boolean {
  const normalized = address.toLowerCase().split("%")[0];
  if (normalized.startsWith("::ffff:") || normalized.startsWith("::") || normalized.startsWith("fe80:")) return false;
  const firstGroup = Number.parseInt(normalized.split(":")[0] || "0", 16);
  if (firstGroup < 0x2000 || firstGroup > 0x3fff) return false;
  if (normalized.startsWith("2001:db8:")) return false;
  if (normalized.startsWith("2001:0000:") || normalized.startsWith("2001:0:")) return false;
  if (normalized.startsWith("2001:0002:") || normalized.startsWith("2001:2:")) return false;
  if (normalized.startsWith("2001:0010:") || normalized.startsWith("2001:10:")) return false;
  if (normalized.startsWith("2002:")) return false;
  return true;
}

function isPublicAddress(address: string, family: number): boolean {
  return family === 4
    ? isPublicIpv4(address)
    : family === 6
      ? isPublicIpv6(address)
      : false;
}

export async function resolvePublicHttpsWebhook(input: string): Promise<PublicWebhookTarget> {
  const url = new URL(input);
  if (url.protocol !== "https:") throw new Error("Webhook endpoints must use HTTPS.");
  if (url.username || url.password || url.hash) throw new Error("Webhook URL credentials and fragments are not allowed.");
  if (url.port && url.port !== "443") throw new Error("Webhook endpoints must use port 443.");
  if (url.search) throw new Error("Webhook URLs cannot contain query parameters. Use request signing instead.");
  if (!url.hostname || isIP(url.hostname) !== 0) throw new Error("Webhook endpoints must use a public DNS hostname, not an IP literal.");

  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((item) => !isPublicAddress(item.address, item.family))) {
    throw new Error("Webhook hostname resolves to a private, reserved or otherwise non-public IP address.");
  }

  return { url, address: addresses[0] };
}

export async function postSignedWebhook(
  target: PublicWebhookTarget,
  secret: string,
  payload: unknown
): Promise<{ status: number }> {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  if (body.byteLength > 256 * 1024) throw new Error("Webhook payload exceeds 256 KB.");

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const { createHmac } = await import("node:crypto");
  const signature = createHmac("sha256", secret)
    .update(timestamp + ".")
    .update(body)
    .digest("hex");

  const pinnedLookup = ((
    _hostname: string,
    _options: unknown,
    callback: (...args: unknown[]) => void
  ) => callback(null, target.address.address, target.address.family)) as LookupFunction;

  const agent = new Agent({ keepAlive: false, maxSockets: 1, lookup: pinnedLookup });
  return new Promise((resolve, reject) => {
    const request = httpsRequest({
      protocol: "https:",
      hostname: target.url.hostname,
      port: 443,
      path: target.url.pathname || "/",
      method: "POST",
      agent,
      servername: target.url.hostname,
      headers: {
        "Content-Type": "application/json",
        "Content-Length": String(body.byteLength),
        "User-Agent": "Kyrqen-Webhooks/1.0",
        "X-Kyrqen-Event": String((payload as { type?: unknown })?.type ?? "event"),
        "X-Kyrqen-Delivery-ID": String((payload as { id?: unknown })?.id ?? ""),
        "X-Kyrqen-Timestamp": timestamp,
        "X-Kyrqen-Signature": "t=" + timestamp + ",v1=" + signature
      },
      timeout: 8000
    }, (response) => {
      const status = response.statusCode ?? 0;
      let received = 0;
      response.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (received > 4096) response.destroy(new Error("Webhook response exceeded 4 KB."));
      });
      response.on("end", () => {
        agent.destroy();
        resolve({ status });
      });
      response.on("error", (error) => {
        agent.destroy();
        reject(error);
      });
    });

    request.on("timeout", () => request.destroy(new Error("Webhook request timed out.")));
    request.on("error", (error) => {
      agent.destroy();
      reject(error);
    });
    request.end(body);
  });
}
