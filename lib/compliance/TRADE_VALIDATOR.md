# Kyrqen deterministic trade validator

## Runtime API

`validateTradeRecord(input, options)` in `tradeValidator.ts` accepts an unknown value, validates its shape with the Zod contract in `tradeSchemas.ts`, and returns a typed result with a status, normalized safe-to-compare values, deterministic findings, and explicit limitations.

```ts
import { validateTradeRecord } from "@/lib/compliance/tradeValidator";

const result = validateTradeRecord({
  containerNumbers: ["CSQU3054383"],
  grossWeight: { value: 18_450, unit: "kg" },
  netWeight: { value: 17_900, unit: "kg" },
  volumeCbm: 31,
  containerPlan: [{ type: "20GP", quantity: 1 }],
  originUnlocode: "MYKUL",
  destinationUnlocode: "SGSIN",
  transportMode: "sea",
  incoterms: {
    code: "FOB",
    version: "2020",
    namedPlace: "Port Klang",
    namedPlaceKind: "port"
  },
  hsCodes: ["0101.21"]
});

if (!result.valid) {
  // Persist the findings for human review; do not treat them as a customs decision.
}
```

## Rule boundaries

- **ISO 6346:** The validator calls the existing `iso6346.ts` implementation, which calculates the ISO 6346 check digit from the first ten characters using the published character values, successive powers of two and modulus eleven. A check-digit match validates recording structure only. It does not prove BIC registration, container existence, ownership or shipment assignment.
- **Weight:** Gross and net measurements are normalized to kilograms for comparison. `lb` uses the exact international avoirdupois pound conversion (0.45359237 kg); `mt` is a metric tonne (1,000 kg); `ton` is a US short ton (907.18474 kg). Original submitted values and units are not rewritten.
- **Container CBM:** General-purpose dry-container nominal capacities are reference values: 20GP 33.2 m³, 40GP 67.7 m³ and 40HC 76.3 m³. A value above nominal total capacity is a critical physical-review signal; at or above 90% utilization is a warning. These checks do not calculate safe loading, usable volume, payload, axle limits, door clearance, cargo geometry or equipment-specific ratings.
- **UN/LOCODE:** Without a supplied `knownLocodes` set, only the five-letter structure and ISO 3166-1 alpha-2 prefix are checked. With a current, normalized UNECE location-code set, membership is checked too. The default engine does not download, cache or claim to verify the current official registry.
- **Incoterms:** The engine recognizes the eleven Incoterms 2020 codes, checks that a named delivery place is present, and restricts FAS, FOB, CFR and CIF to sea or inland-waterway transport modes. It flags the need for a human insurance-document review under CIF/CIP. It does not interpret a contract or certify risk transfer, insurance coverage, export/import clearance, taxes or legal compliance.
- **HS:** Six-digit HS bases and two-digit national extension pairs are structurally checked. A supplied set of repeated `itemReference` declarations is compared on its six-digit base. National extensions, country tariff schedules, product classification, valuation and rules of origin are not independently verified.

## Severity semantics

- `CRITICAL`: A deterministic inconsistency blocks the result (`valid: false`) until a human resolves it against source evidence.
- `WARNING`: The result remains valid for this limited engine but needs operator attention.
- `INFO`: The engine records a boundary or normalization note; it is not a compliance approval.

`PASS` means only that this function did not emit a critical finding. It is not customs clearance, legal certification, a carrier booking/acceptance, a safety approval, or a replacement for human shipment approval.

## Primary references

- ISO 6346: [ISO standard record](https://www.iso.org/standard/90821.html)
- Container identification and check-digit purpose: [BIC check-digit calculator](https://www.bic-code.org/check-digit-calculator/)
- UN/LOCODE: [UNECE UN/LOCODE](https://unece.org/trade/uncefact/unlocode) and [Recommendation No. 16](https://unlocode.unece.org/recommendation16/)
- Incoterms 2020 modes: [ICC Digital Library](https://library.iccwbo.org/clp/clp-incoterms-qa-2020.htm?AGENT=ICC_HQ)
- HS six-digit structure: [World Customs Organization HS FAQ](https://www.wcoomd.org/en/faq/harmonized_system_faq)
- Representative dry-container cubic capacities and manufacturer-variation notice: [DSV container dimensions](https://www.dsv.com/en-us/our-solutions/modes-of-transport/sea-freight/shipping-container-dimensions/dry-container)
