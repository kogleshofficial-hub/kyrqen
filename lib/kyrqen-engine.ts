import { buildCarrierInvoiceAudit, type FinancialChargeRecord } from "./intelligence/carrier-invoice-audit.ts";

export * from "./kyrqen-rules-engine.ts";
export type { CarrierInvoiceAudit, CarrierInvoiceComparison } from "./intelligence/carrier-invoice-audit.ts";

/** Returns a local-only example for the public carrier quote checker. */
export function buildCarrierInvoiceSampleAudit() {
  const common = {
    organization_id: "sample-organization",
    shipment_id: "DEMO-SHIPMENT-0148",
    currency: "USD"
  };
  const charges: FinancialChargeRecord[] = [
    { ...common, id: "sample-quote-freight", charge_kind: "quoted_freight", direction: "customer_quote", description: "Ocean Freight", amount: 1400 },
    { ...common, id: "sample-invoice-freight", charge_kind: "vendor_freight", direction: "vendor_invoice", description: "Ocean Freight", amount: 1500 },
    { ...common, id: "sample-quote-thc", charge_kind: "terminal_handling", direction: "customer_quote", description: "THC", amount: 200 },
    { ...common, id: "sample-invoice-thc", charge_kind: "terminal_handling", direction: "vendor_invoice", description: "THC", amount: 285 }
  ];
  return buildCarrierInvoiceAudit(charges);
}
