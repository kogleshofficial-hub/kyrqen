import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function publicIpv4(value: string): boolean {
  const parts = value.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 0 || b === 168)) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

function publicIpv6(value: string): boolean {
  const normalized = value.toLowerCase().split("%")[0];
  if (normalized.startsWith("::") || normalized.startsWith("fe80:") || normalized.startsWith("fc") || normalized.startsWith("fd")) return false;
  if (!/^[23][0-9a-f]{0,3}:/i.test(normalized)) return false;
  if (normalized.startsWith("2001:db8:") || normalized.startsWith("2001:10:")
    || normalized.startsWith("2001:20:") || normalized.startsWith("2001:0:")
    || normalized.startsWith("2002:") || normalized.startsWith("3fff:")) return false;
  if (normalized.includes("::ffff:")) return false;
  return true;
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return publicIpv4(address);
  if (family === 6) return publicIpv6(address);
  return false;
}

export async function resolvePublicHttpsEndpoint(value: string): Promise<{
  url: URL;
  address: string;
  family: 4 | 6;
}> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("The webhook destination URL is invalid.");
  }
  if (url.protocol !== "https:" || url.username || url.password
    || (url.port !== "" && url.port !== "443")
    || url.hostname.endsWith(".local")
    || url.hostname.endsWith(".internal")
    || url.hostname === "localhost") {
    throw new Error("Webhook destinations must be public HTTPS endpoints on port 443.");
  }

  let addresses: Array<{ address: string; family: number }>;
  const literalFamily = isIP(url.hostname);
  if (literalFamily) {
    addresses = [{ address: url.hostname, family: literalFamily }];
  } else {
    try {
      addresses = await lookup(url.hostname, { all: true, verbatim: true });
    } catch {
      throw new Error("The webhook destination hostname could not be resolved.");
    }
  }
  if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address))) {
    throw new Error("The webhook destination resolves to a non-public address and was rejected.");
  }
  const first = addresses[0];
  return { url, address: first.address, family: first.family as 4 | 6 };
}
