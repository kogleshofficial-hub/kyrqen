export const CHARGE_CODES = [
  "base_ocean_freight",
  "baf_fuel_surcharge",
  "thc_terminal_handling",
  "documentation_fee",
  "detention_demurrage",
  "total_amount"
] as const;

export type ChargeCode = (typeof CHARGE_CODES)[number];

export type ChargeLineItem = {
  code: ChargeCode;
  label: string;
  amount: number;
  currency: string | null;
  source_snippet: string;
};

const CHARGE_PATTERNS: ReadonlyArray<{ code: ChargeCode; label: string; pattern: RegExp }> = [
  { code: "baf_fuel_surcharge", label: "BAF / fuel surcharge", pattern: /\\b(?:baf|bunker adjustment|fuel surcharge|fuel adjustment)\\b/i },
  { code: "thc_terminal_handling", label: "THC / terminal handling", pattern: /\\b(?:thc|terminal handling|terminal charge)\\b/i },
  { code: "documentation_fee", label: "Documentation fee", pattern: /\\b(?:documentation fee|document fee|doc fee|bill of lading fee|b\\/?l fee)\\b/i },
  { code: "detention_demurrage", label: "Detention / demurrage", pattern: /\\b(?:detention|demurrage|per diem|container storage)\\b/i },
  { code: "base_ocean_freight", label: "Base ocean freight", pattern: /\\b(?:base ocean freight|ocean freight|basic freight|sea freight|freight charge)\\b/i },
  { code: "total_amount", label: "Total amount", pattern: /\\b(?:grand total|total amount due|invoice total|total charges|amount due|total payable|total)\\b/i }
];

const CURRENCY_PATTERN = /\\b(AED|AUD|CAD|CHF|CNY|EUR|GBP|HKD|IDR|INR|JPY|KRW|MYR|NZD|PHP|SGD|THB|TWD|USD|VND)\\b/i;

function parseAmount(line: string): number | null {
  const tokens = line.match(/(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?/g);
  if (!tokens?.length) return null;
  const raw = tokens[tokens.length - 1].replace(/,/g, "");
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Number(parsed.toFixed(2)) : null;
}

export function extractCarrierChargeLineItems(
  sourceText: string,
  fallbackCurrency: string | null
): ChargeLineItem[] {
  const items = new Map<ChargeCode, ChargeLineItem>();
  const normalizedFallback = fallbackCurrency?.toUpperCase().match(/^[A-Z]{3}$/)?.[0] ?? null;

  for (const rawLine of sourceText.split(/\\r?\\n/)) {
    const line = rawLine.replace(/\\s+/g, " ").trim();
    if (line.length < 4) continue;
    const match = CHARGE_PATTERNS.find((candidate) => candidate.pattern.test(line));
    if (!match || items.has(match.code)) continue;
    const amount = parseAmount(line);
    if (amount === null) continue;
    const currency = line.match(CURRENCY_PATTERN)?.[1]?.toUpperCase() ?? normalizedFallback;
    items.set(match.code, {
      code: match.code,
      label: match.label,
      amount,
      currency,
      source_snippet: line.slice(0, 500)
    });
  }

  return CHARGE_CODES.flatMap((code) => {
    const item = items.get(code);
    return item ? [item] : [];
  });
}
