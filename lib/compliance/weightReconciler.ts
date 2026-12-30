export type WeightUnit = "KG" | "LB" | "MT";

const KILOGRAMS_PER_UNIT: Readonly<Record<WeightUnit, number>> = Object.freeze({
  KG: 1,
  LB: 0.45359237,
  MT: 1000
});

export type WeightReconciliation = {
  grossKg: number;
  netKg: number;
  packagingKg: number;
  isConsistent: boolean;
};

/** Convert a non-negative freight weight to kilograms. */
export function normalizeWeightToKilograms(value: number, unit: WeightUnit): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError("Weight must be a finite, non-negative number.");
  }
  if (!Object.prototype.hasOwnProperty.call(KILOGRAMS_PER_UNIT, unit)) {
    throw new RangeError("Unsupported weight unit.");
  }
  return value * KILOGRAMS_PER_UNIT[unit];
}

/** Compare gross and net weights after converting both to kilograms. */
export function reconcileGrossAndNetWeight(input: {
  gross: number;
  grossUnit: WeightUnit;
  net: number;
  netUnit: WeightUnit;
}): WeightReconciliation {
  const grossKg = normalizeWeightToKilograms(input.gross, input.grossUnit);
  const netKg = normalizeWeightToKilograms(input.net, input.netUnit);
  const packagingKg = grossKg - netKg;
  return {
    grossKg,
    netKg,
    packagingKg,
    isConsistent: netKg <= grossKg + 1e-9
  };
}
