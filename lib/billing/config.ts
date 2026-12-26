/**
 * Public display mode for pricing CTAs.
 *
 * Beta is the safe default. The flag changes the plan-onboarding language only;
 * it does not create a Stripe Checkout session or activate recurring billing.
 * Do not switch to live until Checkout, verified price IDs, webhook signature
 * handling, entitlement sync, and cancellation flows have been deployed and tested.
 */
export type BillingMode = "beta" | "live";

export function getBillingMode(): BillingMode {
  return process.env.NEXT_PUBLIC_BILLING_MODE === "live" ? "live" : "beta";
}
