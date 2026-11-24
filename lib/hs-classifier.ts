export type HsCodeSuggestion = {
  goods_description: string;
  hs_code: string;
  confidence_score: number;
  confidence_basis: "high" | "medium";
  rationale: string;
  source_snippet: string | null;
  method: "curated_keyword_rule";
  review_required: true;
};

export type CustomsReviewWarning = {
  code: "dangerous_goods_keyword" | "missing_country_of_origin" | "missing_incoterms" | "missing_net_weight" | "missing_gross_weight";
  severity: "warning";
  message: string;
};

type HsRule = {
  pattern: RegExp;
  hsCode: string;
  confidenceScore: number;
  rationale: string;
};

const HS_RULES: readonly HsRule[] = [
  {
    pattern: /\\b(smart ?phones?|mobile phones?)\\b/i,
    hsCode: "851713",
    confidenceScore: 92,
    rationale: "The description expressly identifies smartphones. Confirm the product is a smartphone rather than another telephone device."
  },
  {
    pattern: /\\b(portable computers?|laptops?|notebooks computers?)\\b/i,
    hsCode: "847130",
    confidenceScore: 88,
    rationale: "The description identifies a portable automatic data-processing machine. Confirm its configuration and principal function."
  },
  {
    pattern: /\\b(lithium[ -]?ion batteries|lithium[ -]?ion accumulators?)\\b/i,
    hsCode: "850760",
    confidenceScore: 90,
    rationale: "The description expressly identifies lithium-ion accumulators. Confirm whether the goods are cells, batteries or parts and review dangerous-goods requirements."
  },
  {
    pattern: /\\b(photovoltaic modules?|solar panels?)\\b/i,
    hsCode: "854143",
    confidenceScore: 86,
    rationale: "The description identifies photovoltaic cells assembled in modules or panels. Verify the product construction and current national tariff subdivision."
  },
  {
    pattern: /\\b(led lamps?|led light bulbs?)\\b/i,
    hsCode: "853952",
    confidenceScore: 87,
    rationale: "The description identifies LED lamps. Check the lamp type and whether the goods are lamps, luminaires or parts."
  },
  {
    pattern: /\\b(printed books?|bound books?)\\b/i,
    hsCode: "490199",
    confidenceScore: 80,
    rationale: "The description indicates printed books. Confirm the printed matter is not a dictionary, religious book, brochure or another separately classified item."
  },
  {
    pattern: /\\b(knitted cotton t[ -]?shirts?|cotton t[ -]?shirts?)\\b/i,
    hsCode: "610910",
    confidenceScore: 78,
    rationale: "The description suggests knitted or crocheted cotton T-shirts. Confirm knit construction, garment type, fibre composition and applicable gender/size tariff notes."
  },
  {
    pattern: /\\b(milled rice|semi[ -]?milled rice|wholly milled rice)\\b/i,
    hsCode: "100630",
    confidenceScore: 82,
    rationale: "The description identifies milled rice. Confirm whether the goods are husked, semi-milled, wholly milled or broken rice before accepting the heading."
  }
];

const DANGEROUS_GOODS_TERMS = /\\b(lithium|lithium[ -]?ion|UN ?\d{4}|dangerous goods|hazardous cargo|class ?[1-9]|flammable|corrosive|oxidizing|compressed gas|dry ice|magnetized material)\\b/i;

function cleanDescription(value: string): string {
  return value.replace(/\\s+/g, " ").trim().slice(0, 500);
}

export function extractGoodsDescriptions(
  sourceText: string,
  fallbackDescription: string | null = null
): Array<{ description: string; source_snippet: string | null }> {
  const lines = sourceText.split(/\\r?\\n/).map((line) => line.trim()).filter(Boolean);
  const rows: Array<{ description: string; source_snippet: string | null }> = [];
  const seen = new Set<string>();

  const add = (raw: string, sourceSnippet: string | null): void => {
    const description = cleanDescription(raw.replace(/^[-•*\\d.)\\s]+/, ""));
    const key = description.toLowerCase();
    if (description.length < 5 || description.length > 500 || seen.has(key)) return;
    if (/^(description|goods description|commodity|item description|total|subtotal|quantity|qty|unit price|amount|hs code)$/i.test(description)) return;
    seen.add(key);
    rows.push({ description, source_snippet: sourceSnippet?.slice(0, 500) ?? null });
  };

  let inGoodsSection = false;
  let sectionRows = 0;
  for (const line of lines) {
    if (/\\b(description of goods|goods description|commodity description|description|commodity)\\b/i.test(line)) {
      inGoodsSection = true;
      sectionRows = 0;
      const afterLabel = line.replace(/^.*?\\b(?:description of goods|goods description|commodity description|description|commodity)\\b\\s*[:#-]?\\s*/i, "");
      if (afterLabel.length >= 5 && !/^(of goods|code|qty|quantity)$/i.test(afterLabel)) add(afterLabel, line);
      continue;
    }
    if (inGoodsSection) {
      if (/\\b(total|subtotal|invoice total|gross weight|net weight|incoterms|country of origin)\\b/i.test(line)) {
        inGoodsSection = false;
      } else if (sectionRows < 20 && /[a-z]{3,}/i.test(line)) {
        add(line, line);
        sectionRows += 1;
      }
    }
  }

  if (rows.length === 0 && fallbackDescription) {
    for (const item of fallbackDescription.split(/[;|\\n]+/).map((part) => part.trim()).filter(Boolean)) {
      add(item, null);
    }
  }

  return rows.slice(0, 30);
}

export function suggestHsCodes(
  goods: Array<{ description: string; source_snippet: string | null }>
): HsCodeSuggestion[] {
  const suggestions: HsCodeSuggestion[] = [];
  const seen = new Set<string>();

  for (const good of goods) {
    const match = HS_RULES.find((rule) => rule.pattern.test(good.description));
    if (!match) continue;
    const uniqueKey = good.description.toLowerCase() + ":" + match.hsCode;
    if (seen.has(uniqueKey)) continue;
    seen.add(uniqueKey);
    suggestions.push({
      goods_description: good.description,
      hs_code: match.hsCode,
      confidence_score: match.confidenceScore,
      confidence_basis: match.confidenceScore >= 85 ? "high" : "medium",
      rationale: match.rationale,
      source_snippet: good.source_snippet,
      method: "curated_keyword_rule",
      review_required: true
    });
  }

  return suggestions;
}

export function buildCustomsReviewWarnings(input: {
  sourceText: string;
  incoterms: string | null;
  netWeight: number | null;
  grossWeight: number | null;
}): CustomsReviewWarning[] {
  const warnings: CustomsReviewWarning[] = [];
  const source = input.sourceText;

  if (DANGEROUS_GOODS_TERMS.test(source)) {
    warnings.push({
      code: "dangerous_goods_keyword",
      severity: "warning",
      message: "The source contains a dangerous-goods or battery keyword. Confirm the exact product, UN number, transport mode, packing instruction and carrier acceptance before shipping."
    });
  }
  if (!/\\b(country of origin|made in|origin of goods|country of manufacture)\\b/i.test(source)) {
    warnings.push({
      code: "missing_country_of_origin",
      severity: "warning",
      message: "Country of origin was not found in the readable source text. Confirm the declared origin before customs preparation."
    });
  }
  if (!input.incoterms) {
    warnings.push({
      code: "missing_incoterms",
      severity: "warning",
      message: "No Incoterm was detected. Confirm the agreed trade term and named place with the commercial documents."
    });
  }
  if (input.netWeight === null) {
    warnings.push({
      code: "missing_net_weight",
      severity: "warning",
      message: "Net weight was not detected. Check whether the destination customs entry requires it."
    });
  }
  if (input.grossWeight === null) {
    warnings.push({
      code: "missing_gross_weight",
      severity: "warning",
      message: "Gross weight was not detected. Confirm the shipping weight from the source document."
    });
  }

  return warnings;
}

export function describeHsReviewLimit(): string {
  return "HS suggestions are rule-based review candidates, not official tariff rulings. Confirm the full product specification, destination-country tariff schedule and current customs guidance before filing.";
}
