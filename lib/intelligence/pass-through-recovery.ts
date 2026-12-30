export type PassThroughChargeRecord = {
  id: string;
  organization_id: string;
  shipment_id: string;
  direction: string;
  description: string;
  amount: number | string;
  currency: string;
  customer_billed: boolean;
  customer_invoice_reference?: string | null;
  reference_number?: string | null;
  source_document_id?: string | null;
  created_at?: string | null;
};

export type CurrencyRecoveryTotal = {
  currency: string;
  unbilledCount: number;
  unbilledAmount: number;
  billedCount: number;
  billedAmount: number;
};

export type PassThroughRecoverySummary = {
  totalPassThroughCharges: number;
  unbilledCount: number;
  billedCount: number;
  currencies: CurrencyRecoveryTotal[];
  invalidAmountCount: number;
  methodology: string;
};

function amountOf(value: unknown): number | null {
  const amount = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value.replace(/,/g, ""))
      : NaN;
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function buildPassThroughRecoverySummary(
  charges: PassThroughChargeRecord[]
): PassThroughRecoverySummary {
  const totals = new Map<string, CurrencyRecoveryTotal>();
  let unbilledCount = 0;
  let billedCount = 0;
  let invalidAmountCount = 0;
  let totalPassThroughCharges = 0;

  for (const charge of charges) {
    if (!charge || charge.direction !== "pass_through") continue;
    if (!charge.id || !charge.organization_id || !charge.shipment_id) continue;
    if (typeof charge.currency !== "string" || !/^[A-Z]{3}$/.test(charge.currency)) continue;
    totalPassThroughCharges += 1;
    const current = totals.get(charge.currency) ?? {
      currency: charge.currency,
      unbilledCount: 0,
      unbilledAmount: 0,
      billedCount: 0,
      billedAmount: 0
    };
    const amount = amountOf(charge.amount);
    if (amount === null) {
      invalidAmountCount += 1;
      totals.set(charge.currency, current);
      continue;
    }

    if (charge.customer_billed === true) {
      billedCount += 1;
      current.billedCount += 1;
      current.billedAmount += amount;
    } else {
      unbilledCount += 1;
      current.unbilledCount += 1;
      current.unbilledAmount += amount;
    }
    totals.set(charge.currency, current);
  }

  return {
    totalPassThroughCharges,
    unbilledCount,
    billedCount,
    currencies: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    invalidAmountCount,
    methodology: "Pass-through ledger records only. Unbilled amounts are grouped by ISO currency and are not combined across currencies. A record is marked recovered only when an authorized operator supplies a customer invoice reference."
  };
}
