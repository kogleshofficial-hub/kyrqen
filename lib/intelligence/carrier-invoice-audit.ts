export type FinancialChargeDirection =
  | "customer_quote"
  | "vendor_invoice"
  | "pass_through"
  | "customer_invoice";

export type FinancialChargeRecord = {
  id: string;
  organization_id: string;
  shipment_id: string;
  charge_kind: string;
  direction: FinancialChargeDirection | string;
  description: string;
  amount: number | string;
  currency: string;
  reference_number?: string | null;
  source_document_id?: string | null;
  evidence_note?: string | null;
  customer_billed?: boolean;
  customer_invoice_reference?: string | null;
  incurred_at?: string | null;
  created_at?: string | null;
};

export type CarrierInvoiceComparison = {
  key: string;
  organizationId: string;
  shipmentId: string;
  chargeKind: string;
  description: string;
  currency: string;
  status: "potential_overage" | "within_quote" | "no_quote" | "ambiguous" | "invalid_amount";
  quoteAmount: number | null;
  vendorAmount: number | null;
  varianceAmount: number | null;
  variancePercent: number | null;
  quoteRecords: FinancialChargeRecord[];
  vendorRecords: FinancialChargeRecord[];
  explanation: string;
};

export type CarrierInvoiceAudit = {
  comparisons: CarrierInvoiceComparison[];
  summary: {
    vendorInvoiceLines: number;
    potentialOverages: number;
    withinQuote: number;
    noQuote: number;
    ambiguousMatches: number;
    invalidAmountLines: number;
    currencies: string[];
  };
  methodology: {
    matchingRule: string;
    tolerance: number;
    limitation: string;
  };
};

function normaliseDescription(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function safeAmount(value: unknown): number | null {
  const amount = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value.replace(/,/g, ""))
      : NaN;
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function comparisonChargeKind(value: string): string {
  return value === "quoted_freight" || value === "vendor_freight" ? "freight" : value;
}

function comparisonKey(record: FinancialChargeRecord): string {
  return JSON.stringify([
    record.organization_id,
    record.shipment_id,
    comparisonChargeKind(record.charge_kind),
    record.currency,
    normaliseDescription(record.description)
  ]);
}

export function buildCarrierInvoiceAudit(
  charges: FinancialChargeRecord[],
  tolerance = 0.01
): CarrierInvoiceAudit {
  const safeTolerance = Number.isFinite(tolerance) && tolerance >= 0 ? tolerance : 0.01;
  const groups = new Map<string, {
    sample: FinancialChargeRecord;
    quotes: FinancialChargeRecord[];
    invoices: FinancialChargeRecord[];
  }>();
  let vendorInvoiceLines = 0;
  let invalidAmountLines = 0;
  const currencies = new Set<string>();

  for (const charge of charges) {
    if (!charge || !charge.id || !charge.organization_id || !charge.shipment_id) continue;
    if (charge.direction !== "customer_quote" && charge.direction !== "vendor_invoice") continue;
    const amount = safeAmount(charge.amount);
    if (amount === null) {
      invalidAmountLines += charge.direction === "vendor_invoice" ? 1 : 0;
      continue;
    }
    if (typeof charge.currency !== "string" || !/^[A-Z]{3}$/.test(charge.currency)) continue;
    if (!normaliseDescription(charge.description)) continue;
    if (charge.direction === "vendor_invoice") vendorInvoiceLines += 1;
    currencies.add(charge.currency);

    const key = comparisonKey(charge);
    const group = groups.get(key) ?? {
      sample: charge,
      quotes: [],
      invoices: []
    };
    if (charge.direction === "customer_quote") group.quotes.push(charge);
    else group.invoices.push(charge);
    groups.set(key, group);
  }

  const comparisons: CarrierInvoiceComparison[] = [];
  for (const [key, group] of groups) {
    if (group.invoices.length === 0) continue;

    let status: CarrierInvoiceComparison["status"];
    let quoteAmount: number | null = null;
    let vendorAmount: number | null = null;
    let varianceAmount: number | null = null;
    let variancePercent: number | null = null;
    let explanation: string;

    if (group.quotes.length > 1 || group.invoices.length > 1) {
      status = "ambiguous";
      explanation = "Multiple quote or vendor rows share the same shipment, charge type, currency and description. A one-to-one comparison would be unsafe.";
    } else if (group.quotes.length === 0) {
      status = "no_quote";
      vendorAmount = safeAmount(group.invoices[0].amount);
      explanation = "No recorded customer quote matches this vendor invoice line. Record or link the applicable contractual quote before evaluating a variance.";
    } else {
      quoteAmount = safeAmount(group.quotes[0].amount);
      vendorAmount = safeAmount(group.invoices[0].amount);
      if (quoteAmount === null || vendorAmount === null) {
        status = "invalid_amount";
        explanation = "A quote or vendor amount is invalid. No comparison has been calculated.";
      } else {
        varianceAmount = vendorAmount - quoteAmount;
        variancePercent = quoteAmount > 0 ? (varianceAmount / quoteAmount) * 100 : null;
        status = varianceAmount > safeTolerance ? "potential_overage" : "within_quote";
        explanation = status === "potential_overage"
          ? "The recorded vendor amount exceeds the one-to-one customer quote for this exact charge key. Verify the contract, validity period, accessorial basis, units, taxes and source documents before disputing."
          : "The recorded vendor amount does not exceed the matched customer quote beyond the configured rounding tolerance.";
      }
    }

    comparisons.push({
      key,
      organizationId: group.sample.organization_id,
      shipmentId: group.sample.shipment_id,
      chargeKind: group.sample.charge_kind,
      description: group.sample.description,
      currency: group.sample.currency,
      status,
      quoteAmount,
      vendorAmount,
      varianceAmount,
      variancePercent,
      quoteRecords: group.quotes,
      vendorRecords: group.invoices,
      explanation
    });
  }

  comparisons.sort((left, right) => {
    const priority = (value: CarrierInvoiceComparison["status"]) =>
      value === "potential_overage" ? 0
        : value === "ambiguous" ? 1
          : value === "no_quote" ? 2
            : value === "invalid_amount" ? 3 : 4;
    return priority(left.status) - priority(right.status)
      || left.description.localeCompare(right.description);
  });

  return {
    comparisons,
    summary: {
      vendorInvoiceLines,
      potentialOverages: comparisons.filter((item) => item.status === "potential_overage").length,
      withinQuote: comparisons.filter((item) => item.status === "within_quote").length,
      noQuote: comparisons.filter((item) => item.status === "no_quote").length,
      ambiguousMatches: comparisons.filter((item) => item.status === "ambiguous").length,
      invalidAmountLines,
      currencies: [...currencies].sort()
    },
    methodology: {
      matchingRule: "Exact tenant, shipment, compatible charge type, ISO currency and normalized description. Quoted freight and vendor freight are treated as the same freight category. A calculated variance is emitted only for exactly one customer_quote row and exactly one vendor_invoice row.",
      tolerance: safeTolerance,
      limitation: "This compares manually recorded ledger values only. It does not read carrier rate cards, contracts, GPS, gate events or payment status, and it does not block a payable or establish that a charge is invalid."
    }
  };
}

export function buildCarrierDisputeDraft(comparison: CarrierInvoiceComparison): {
  subject: string;
  body: string;
} | null {
  if (
    comparison.status !== "potential_overage"
    || comparison.quoteAmount === null
    || comparison.vendorAmount === null
    || comparison.varianceAmount === null
    || comparison.varianceAmount <= 0
  ) return null;

  const quote = comparison.quoteRecords[0];
  const invoice = comparison.vendorRecords[0];
  const amount = (value: number) => value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const safe = (value: unknown, fallback: string) =>
    typeof value === "string" && value.trim() ? value.replace(/[\r\n]+/g, " ").trim() : fallback;

  const shipmentReference = safe(comparison.shipmentId, "shipment reference to be confirmed");
  const subject = "Request for charge clarification - " + shipmentReference;
  const body = [
    "Hello,",
    "",
    "Please review the freight charge below. Kyrqen's recorded quote-to-invoice comparison shows a potential variance. This is a request for supporting detail, not a final finding that the charge is invalid.",
    "",
    "Shipment: " + shipmentReference,
    "Charge: " + comparison.description,
    "Charge type: " + comparison.chargeKind,
    "Currency: " + comparison.currency,
    "Recorded quote: " + amount(comparison.quoteAmount) + " " + comparison.currency,
    "Vendor invoice: " + amount(comparison.vendorAmount) + " " + comparison.currency,
    "Potential variance: " + amount(comparison.varianceAmount) + " " + comparison.currency,
    quote?.reference_number ? "Quote reference: " + safe(quote.reference_number, "not recorded") : "Quote reference: not recorded",
    invoice?.reference_number ? "Vendor invoice reference: " + safe(invoice.reference_number, "not recorded") : "Vendor invoice reference: not recorded",
    "",
    "Please provide the applicable contract/rate-card item, effective date, calculation basis, units, accessorial approval and any terminal or gate-event evidence supporting the billed amount.",
    "",
    "The source documents recorded in our shipment file will be reviewed and attached separately by our operations team. No payment instruction has been changed by this comparison.",
    "",
    "Thank you,",
    "Freight Operations",
    "",
    "Prepared with Kyrqen Pro. Unsent draft; verify all source values and recipients before use."
  ];
  return { subject, body: body.join("\n") };
}
