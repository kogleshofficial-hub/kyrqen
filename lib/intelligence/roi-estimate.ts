export type OperationalValueInput = {
  packetCount: number;
  minutesPerPacket: number;
  hourlyCostPerHour: number;
  workloadReductionPercent: number;
  monthlyExposure: number;
  exposureReductionPercent: number;
  plannedPlanPrice: number;
};

export type OperationalValueEstimate = {
  manualReviewHours: number;
  hoursReleased: number;
  laborValue: number;
  monthlyExposure: number;
  exposureValue: number;
  plannedPlanPrice: number;
  netModeledValue: number;
};

function nonNegative(name: string, value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(name + " must be a finite, non-negative number.");
  }
  return value;
}

function percentage(name: string, value: number): number {
  const result = nonNegative(name, value);
  if (result > 100) {
    throw new RangeError(name + " must not exceed 100.");
  }
  return result;
}

/**
 * Calculate a scenario from operator-entered inputs.
 * Reduction percentages are assumptions, not measured Kyrqen outcomes.
 */
export function estimateOperationalValue(input: OperationalValueInput): OperationalValueEstimate {
  const packetCount = nonNegative("packetCount", input.packetCount);
  const minutesPerPacket = nonNegative("minutesPerPacket", input.minutesPerPacket);
  const hourlyCostPerHour = nonNegative("hourlyCostPerHour", input.hourlyCostPerHour);
  const workloadReductionPercent = percentage("workloadReductionPercent", input.workloadReductionPercent);
  const monthlyExposure = nonNegative("monthlyExposure", input.monthlyExposure);
  const exposureReductionPercent = percentage("exposureReductionPercent", input.exposureReductionPercent);
  const plannedPlanPrice = nonNegative("plannedPlanPrice", input.plannedPlanPrice);

  const manualReviewHours = packetCount * minutesPerPacket / 60;
  const hoursReleased = manualReviewHours * workloadReductionPercent / 100;
  const laborValue = hoursReleased * hourlyCostPerHour;
  const exposureValue = monthlyExposure * exposureReductionPercent / 100;

  return {
    manualReviewHours,
    hoursReleased,
    laborValue,
    monthlyExposure,
    exposureValue,
    plannedPlanPrice,
    netModeledValue: laborValue + exposureValue - plannedPlanPrice
  };
}


export type PacketPlanPriceInput = {
  packetCount: number;
  includedPackets: number;
  baseMonthlyPrice: number;
  overagePricePerPacket: number;
};

/** Calculate a monthly tier price from included packet volume and stated overage. */
export function calculatePacketPlanPrice(input: PacketPlanPriceInput): number {
  const packetCount = nonNegative("packetCount", input.packetCount);
  const includedPackets = nonNegative("includedPackets", input.includedPackets);
  const baseMonthlyPrice = nonNegative("baseMonthlyPrice", input.baseMonthlyPrice);
  const overagePricePerPacket = nonNegative("overagePricePerPacket", input.overagePricePerPacket);

  if (!Number.isInteger(packetCount) || !Number.isInteger(includedPackets)) {
    throw new RangeError("packetCount and includedPackets must be whole numbers.");
  }

  return baseMonthlyPrice + Math.max(0, packetCount - includedPackets) * overagePricePerPacket;
}
