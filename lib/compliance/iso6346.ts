export type ISO6346Validation = {
  normalized: string;
  formatValid: boolean;
  calculatedCheckDigit: number | null;
  suppliedCheckDigit: number | null;
  valid: boolean;
  suggestedCorrection: string | null;
  error: string | null;
};

const LETTER_VALUES: Readonly<Record<string, number>> = Object.freeze({
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18,
  I: 19, J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27,
  Q: 28, R: 29, S: 30, T: 31, U: 32, V: 34, W: 35, X: 36,
  Y: 37, Z: 38
});

const CONTAINER_PATTERN = /^[A-Z]{3}[UJZ][0-9]{7}$/;
const OWNER_AND_SERIAL_PATTERN = /^[A-Z]{3}[UJZ][0-9]{6}$/;

function normalizeInput(value: string): string {
  return value.replace(/[\s-]/g, "").toUpperCase();
}

function characterValue(character: string): number | null {
  if (/^[0-9]$/.test(character)) return Number(character);
  return LETTER_VALUES[character] ?? null;
}

/**
 * Calculate the ISO 6346 check digit from the first ten characters
 * (three-letter owner code, equipment category, and six-digit serial).
 */
export type ISO6346CalculationTerm = {
  position: number;
  character: string;
  characterValue: number;
  weight: number;
  product: number;
};

export type ISO6346CalculationBreakdown = {
  normalizedPrefix: string;
  terms: ISO6346CalculationTerm[];
  weightedSum: number;
  remainder: number;
  calculatedCheckDigit: number;
};

/**
 * Return the exact ISO 6346 weighted terms used to calculate a check digit.
 * This is a presentation aid for deterministic validation; it does not
 * establish that an equipment identifier is assigned or physically genuine.
 */
export function getISO6346CheckDigitBreakdown(value: string): ISO6346CalculationBreakdown {
  const normalized = normalizeInput(value);

  if (!OWNER_AND_SERIAL_PATTERN.test(normalized)) {
    throw new TypeError("ISO 6346 calculation requires exactly ten valid prefix characters.");
  }

  const terms = Array.from({ length: 10 }, (_, index) => {
    const character = normalized[index];
    const numericValue = characterValue(character);

    if (numericValue === null) {
      throw new TypeError("Container identifier contains an unsupported character.");
    }

    const weight = 2 ** index;
    return {
      position: index + 1,
      character,
      characterValue: numericValue,
      weight,
      product: numericValue * weight
    };
  });

  const weightedSum = terms.reduce((sum, term) => sum + term.product, 0);
  const remainder = weightedSum % 11;

  return {
    normalizedPrefix: normalized,
    terms,
    weightedSum,
    remainder,
    calculatedCheckDigit: remainder === 10 ? 0 : remainder
  };
}

export function calculateISO6346CheckDigit(value: string): number {
  return getISO6346CheckDigitBreakdown(value).calculatedCheckDigit;
}

function suggestSingleCharacterCorrection(normalized: string): string | null {
  const likelyConfusions: Readonly<Record<string, readonly string[]>> = {
    "0": ["O", "D", "Q"],
    O: ["0", "D", "Q"],
    "1": ["I"],
    I: ["1"],
    "2": ["Z"],
    Z: ["2"],
    "5": ["S"],
    S: ["5"],
    "6": ["G"],
    G: ["6"],
    "8": ["B"],
    B: ["8"]
  };

  const suggestions = new Set<string>();

  for (let index = 0; index < 10; index += 1) {
    const replacements = likelyConfusions[normalized[index]] ?? [];

    for (const replacement of replacements) {
      const candidate = normalized.slice(0, index) + replacement + normalized.slice(index + 1);

      if (!OWNER_AND_SERIAL_PATTERN.test(candidate)) continue;

      const expectedDigit = calculateISO6346CheckDigit(candidate);
      const fullCandidate = candidate + String(expectedDigit);

      if (fullCandidate !== normalized) suggestions.add(fullCandidate);
    }
  }

  return suggestions.size === 1 ? [...suggestions][0] : null;
}

/**
 * Validate the complete eleven-character ISO 6346 identifier.
 * A valid check digit does not prove that the container exists or is registered.
 */
export function validateISO6346ContainerNumber(value: string): ISO6346Validation {
  const normalized = normalizeInput(value);

  if (!CONTAINER_PATTERN.test(normalized)) {
    return {
      normalized,
      formatValid: false,
      calculatedCheckDigit: null,
      suppliedCheckDigit: /^[0-9]$/.test(normalized.at(-1) ?? "") ? Number(normalized.at(-1)) : null,
      valid: false,
      suggestedCorrection: null,
      error: "Expected four letters followed by seven digits, with equipment category U, J, or Z."
    };
  }

  const prefix = normalized.slice(0, 10);
  const suppliedCheckDigit = Number(normalized[10]);
  const calculatedCheckDigit = calculateISO6346CheckDigit(prefix);
  const valid = calculatedCheckDigit === suppliedCheckDigit;

  return {
    normalized,
    formatValid: true,
    calculatedCheckDigit,
    suppliedCheckDigit,
    valid,
    suggestedCorrection: valid
      ? null
      : suggestSingleCharacterCorrection(normalized) ?? prefix + String(calculatedCheckDigit),
    error: valid ? null : "ISO 6346 check digit mismatch."
  };
}
