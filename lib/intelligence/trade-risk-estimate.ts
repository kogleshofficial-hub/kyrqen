export const MODELED_DISCREPANCY_RATE = 0.042;
export const MODELED_MANUAL_REVIEW_MINUTES = 14;

export type TradeRiskEstimate = {
  estimatedDiscrepancies: number;
  monthlyExposureUsd: number;
  annualExposureUsd: number;
  manualReviewHours: number;
};

/**
 * Transparent planning arithmetic. These constants are scenario assumptions,
 * not independently measured industry benchmarks or Kyrqen outcome claims.
 */
export function calculateTradeRiskEstimate(
  monthlyPackets: number,
  averageCostPerExceptionUsd: number
): TradeRiskEstimate {
  if (!Number.isFinite(monthlyPackets) || !Number.isFinite(averageCostPerExceptionUsd)) {
    throw new TypeError("Trade-risk inputs must be finite numbers.");
  }
  if (!Number.isInteger(monthlyPackets) || monthlyPackets < 0) {
    throw new RangeError("Monthly packet volume must be a non-negative integer.");
  }
  if (averageCostPerExceptionUsd < 0) {
    throw new RangeError("Average exception cost cannot be negative.");
  }

  const estimatedDiscrepancies = Math.round(monthlyPackets * MODELED_DISCREPANCY_RATE);
  const monthlyExposureUsd = estimatedDiscrepancies * averageCostPerExceptionUsd;

  return {
    estimatedDiscrepancies,
    monthlyExposureUsd,
    annualExposureUsd: monthlyExposureUsd * 12,
    manualReviewHours: (monthlyPackets * MODELED_MANUAL_REVIEW_MINUTES) / 60
  };
}
