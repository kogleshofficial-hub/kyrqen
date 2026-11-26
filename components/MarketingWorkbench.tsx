"use client";

import { useMemo, useState } from "react";

type ScenarioId = "ocean" | "road" | "audit";

const scenarios: Array<{
  id: ScenarioId;
  name: string;
  actionLabel: string;
  eyebrow: string;
  description: string;
  reference: string;
  route: string;
  fields: Array<[string, string]>;
  result: string;
  resultTone: "verified" | "mismatch";
}> = [
  {
    id: "ocean",
    name: "Ocean B/L",
    actionLabel: "Simulate Ocean B/L",
    eyebrow: "SIMULATED MSC DOCUMENT",
    description: "A sea freight Bill of Lading with a container identifier, port pair and cargo weight.",
    reference: "MEDUSG123456",
    route: "SGSIN Singapore  →  MYPKG Port Klang",
    fields: [
      ["Carrier label", "MSC (sample only)"],
      ["Container", "MSCU1234566"],
      ["Gross weight", "18,420 kg"],
      ["Packages", "840 cartons"],
      ["Shipper", "Northstar Components Pte Ltd"],
      ["Consignee", "Klang Industrial Supply Sdn Bhd"]
    ],
    result: "Sea document fields are present. The sample container check digit is valid. An operator must still compare the values with the signed source.",
    resultTone: "verified"
  },
  {
    id: "road",
    name: "Road Consignment Note",
    actionLabel: "Simulate Road Consignment Note",
    eyebrow: "SIMULATED ROAD DOCUMENT",
    description: "A regional road consignment note. No ocean container number is expected or required.",
    reference: "MYCN-2026-8841",
    route: "Johor Bahru  →  Port Klang",
    fields: [
      ["Document reference", "MYCN-2026-8841"],
      ["Vehicle registration", "BKV 2183"],
      ["Gross weight", "7,850 kg"],
      ["Packages", "12 pallets"],
      ["Consignor", "Southern Parts Trading"],
      ["Consignee", "Portside Assembly Works"]
    ],
    result: "Road validation uses the consignment reference, parties, route and cargo quantity or weight. No ISO 6346 container check is applied.",
    resultTone: "verified"
  },
  {
    id: "audit",
    name: "Multi-document weight audit",
    actionLabel: "Test Multi-Doc Weight Mismatch Audit",
    eyebrow: "SIMULATED RECONCILIATION",
    description: "Compare the same shipment weight recorded on its Bill of Lading and Packing List.",
    reference: "B/L MEDUSG123456",
    route: "SGSIN Singapore  →  MYPKG Port Klang",
    fields: [
      ["Bill of Lading gross weight", "18,420 kg"],
      ["Packing List gross weight", "19,020 kg"],
      ["Difference", "+600 kg"],
      ["Difference percentage", "3.26%"],
      ["Package count", "840 on both documents"],
      ["Decision", "Operator review required"]
    ],
    result: "A 600 kg difference is flagged for review. Kyrqen does not change either source value or approve the shipment automatically.",
    resultTone: "mismatch"
  }
];

const formatMoney = (value: number) => "$" + Math.round(value).toLocaleString("en-US");

export function MarketingWorkbench() {
  const [scenario, setScenario] = useState<ScenarioId>("ocean");
  const [monthlyShipments, setMonthlyShipments] = useState(500);
  const [manualMinutes, setManualMinutes] = useState(12);
  const [reviewMinutes, setReviewMinutes] = useState(4);
  const [hourlyRate, setHourlyRate] = useState(24);
  const [containers, setContainers] = useState(8);
  const [demurrageDays, setDemurrageDays] = useState(1);
  const [dailyRate, setDailyRate] = useState(180);
  const [auditReviewed, setAuditReviewed] = useState(false);

  function resetPreview() {
    setScenario("ocean");
    setAuditReviewed(false);
    setMonthlyShipments(500);
    setManualMinutes(12);
    setReviewMinutes(4);
    setHourlyRate(24);
    setContainers(8);
    setDemurrageDays(1);
    setDailyRate(180);
  }

  const activeScenario = scenarios.find((item) => item.id === scenario) ?? scenarios[0];
  const estimate = useMemo(() => {
    const minutesReturned = Math.max(0, manualMinutes - reviewMinutes);
    const reviewHours = monthlyShipments * minutesReturned / 60;
    const laborCapacityValue = reviewHours * hourlyRate;
    const demurrageExposure = containers * demurrageDays * dailyRate;
    return { reviewHours, laborCapacityValue, demurrageExposure };
  }, [monthlyShipments, manualMinutes, reviewMinutes, hourlyRate, containers, demurrageDays, dailyRate]);

  return (
    <div className="mx-auto w-full max-w-7xl px-5">
      <section id="workbench" className="py-20 md:py-28">
        <div className="mb-9 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="mb-3 text-xs font-bold tracking-[0.18em] text-emerald-700">DOCUMENT TO SHIPMENT WORKBENCH</p>
            <h2 className="max-w-3xl text-3xl font-semibold tracking-tight text-slate-950 md:text-5xl">See how the rules change with the document.</h2>
          </div>
          <p className="max-w-md text-sm leading-7 text-slate-600">These are controlled examples with simulated values. They demonstrate document-specific checks, not live carrier data or an extraction accuracy claim.</p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-2">
              <p className="text-[11px] font-bold tracking-[0.14em] text-slate-500">SELECT A TEST CASE</p>
              <button type="button" onClick={resetPreview} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-[10px] font-semibold text-slate-700 hover:border-slate-400">Reset preview</button>
            </div>
            {scenarios.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  setScenario(item.id);
                  setAuditReviewed(false);
                }}
                aria-pressed={scenario === item.id}
                className={"mb-2 flex min-h-20 w-full flex-col items-start rounded-xl border px-4 py-3 text-left transition " + (scenario === item.id ? "border-slate-900 bg-slate-950 text-white" : "border-transparent bg-slate-50 text-slate-800 hover:border-slate-300 hover:bg-white")}
              >
                <span className="text-sm font-semibold">{item.actionLabel}</span>
                <span className={"mt-1 text-xs " + (scenario === item.id ? "text-slate-300" : "text-slate-500")}>{item.description}</span>
              </button>
            ))}
            <div className="mt-3 rounded-xl border border-dashed border-slate-300 p-4">
              <p className="font-mono text-[10px] tracking-wide text-slate-500">SIMULATION ENVIRONMENT</p>
              <p className="mt-2 text-xs leading-5 text-slate-600">No file is uploaded. No shipment record is created. No third-party carrier system is contacted.</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <p className="font-mono text-[10px] font-bold tracking-[0.15em] text-slate-500">{activeScenario.eyebrow}</p>
                <h3 className="mt-1 text-lg font-semibold text-slate-950">{activeScenario.name}</h3>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-[10px] text-slate-600">DEMO DATA</span>
            </div>
            <div className="px-5 py-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="font-mono text-[10px] tracking-wide text-slate-500">PRIMARY REFERENCE</p>
                  <p className="mt-2 break-all font-mono text-sm font-semibold text-slate-950">{activeScenario.reference}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="font-mono text-[10px] tracking-wide text-slate-500">ROUTE</p>
                  <p className="mt-2 text-sm font-semibold text-slate-950">{activeScenario.route}</p>
                </div>
              </div>
              <div className="mt-5 divide-y divide-slate-100">
                {activeScenario.fields.map(([label, value]) => (
                  <div key={label} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-xs text-slate-500">{label}</span>
                    <strong className="break-words text-left text-sm font-medium text-slate-900 sm:text-right">{value}</strong>
                  </div>
                ))}
              </div>
              <div className={"mt-5 rounded-xl border p-4 " + (activeScenario.resultTone === "verified" ? "border-emerald-200 bg-emerald-50" : "border-[#FECACA] bg-[#FEF2F2]")}>
                <div className={"flex items-center gap-2 text-xs font-bold " + (activeScenario.resultTone === "verified" ? "text-emerald-800" : "text-[#991B1B]")}>
                  <span className="h-2 w-2 rounded-full bg-current" />
                  {activeScenario.resultTone === "verified" ? "RULE CHECK COMPLETE" : "WEIGHT MISMATCH FOUND"}
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-700">
                  {activeScenario.id === "audit" && auditReviewed
                    ? "The operator recorded a review in this simulation. The original values remain unchanged. This does not approve a real shipment."
                    : activeScenario.result}
                </p>
                {activeScenario.id === "audit" ? (
                  <button
                    type="button"
                    onClick={() => setAuditReviewed((current) => !current)}
                    className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-amber-300 bg-white px-4 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    {auditReviewed ? "Undo simulated review" : "Record operator review"}
                  </button>
                ) : null}
              </div>
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-mono text-[10px] font-bold tracking-[0.14em] text-slate-500">APPROVAL GATE PREVIEW</p>
                <p className="mt-2 text-sm font-semibold text-slate-900">
                  {activeScenario.id === "audit" && !auditReviewed
                    ? "Review needed before approval"
                    : "Awaiting authorized operator approval"}
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  This sandbox does not create a shipment. A real approval requires an authenticated workspace operator and the database approval transaction.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="roi" className="border-y border-slate-200 py-20 md:py-24">
        <div className="mb-9 max-w-3xl">
          <p className="mb-3 text-xs font-bold tracking-[0.18em] text-emerald-700">WORKLOAD AND FREE-TIME ESTIMATOR</p>
          <h2 className="text-3xl font-semibold tracking-tight text-slate-950 md:text-5xl">Put your own operating assumptions in the model.</h2>
          <p className="mt-4 text-sm leading-7 text-slate-600">Estimate review capacity and potential demurrage exposure separately. Results are arithmetic illustrations. They are not a promise of Kyrqen savings or avoided charges.</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_0.8fr]">
          <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2">
            <label className="flex flex-col gap-2 text-xs font-semibold text-slate-700">Shipments per month
              <input type="number" min="0" max="100000" value={monthlyShipments} onChange={(event) => setMonthlyShipments(Math.max(0, Number(event.target.value) || 0))} className="h-11 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm" />
            </label>
            <label className="flex flex-col gap-2 text-xs font-semibold text-slate-700">Manual handling minutes per file
              <input type="number" min="0" max="1440" value={manualMinutes} onChange={(event) => setManualMinutes(Math.max(0, Number(event.target.value) || 0))} className="h-11 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm" />
            </label>
            <label className="flex flex-col gap-2 text-xs font-semibold text-slate-700">Review minutes per file
              <input type="number" min="0" max="1440" value={reviewMinutes} onChange={(event) => setReviewMinutes(Math.max(0, Number(event.target.value) || 0))} className="h-11 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm" />
            </label>
            <label className="flex flex-col gap-2 text-xs font-semibold text-slate-700">Loaded labor cost per hour (USD)
              <input type="number" min="0" max="10000" value={hourlyRate} onChange={(event) => setHourlyRate(Math.max(0, Number(event.target.value) || 0))} className="h-11 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm" />
            </label>
            <label className="flex flex-col gap-2 text-xs font-semibold text-slate-700">Containers at risk
              <input type="number" min="0" max="100000" value={containers} onChange={(event) => setContainers(Math.max(0, Number(event.target.value) || 0))} className="h-11 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm" />
            </label>
            <label className="flex flex-col gap-2 text-xs font-semibold text-slate-700">Illustrative demurrage days
              <input type="number" min="0" max="365" value={demurrageDays} onChange={(event) => setDemurrageDays(Math.max(0, Number(event.target.value) || 0))} className="h-11 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm" />
            </label>
            <label className="flex flex-col gap-2 text-xs font-semibold text-slate-700 sm:col-span-2">Daily charge per container (USD)
              <input type="number" min="0" max="1000000" value={dailyRate} onChange={(event) => setDailyRate(Math.max(0, Number(event.target.value) || 0))} className="h-11 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm sm:max-w-xs" />
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <div className="rounded-2xl border border-slate-900 bg-slate-950 p-6 text-white">
              <p className="font-mono text-[10px] tracking-[0.15em] text-slate-400">POTENTIAL REVIEW CAPACITY</p>
              <p className="mt-3 text-4xl font-semibold tabular-nums">{estimate.reviewHours.toFixed(1)} <span className="text-lg font-normal text-slate-400">hours</span></p>
              <p className="mt-2 text-xs leading-5 text-slate-300">Monthly time difference based on the minutes entered above.</p>
              <div className="mt-5 border-t border-slate-700 pt-4">
                <p className="font-mono text-[10px] text-slate-400">ILLUSTRATIVE LABOR CAPACITY VALUE</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(estimate.laborCapacityValue)}</p>
              </div>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
              <p className="font-mono text-[10px] tracking-[0.15em] text-amber-800">POTENTIAL DEMURRAGE EXPOSURE</p>
              <p className="mt-3 text-4xl font-semibold tabular-nums text-slate-950">{formatMoney(estimate.demurrageExposure)}</p>
              <p className="mt-2 text-xs leading-5 text-slate-700">{containers} containers × {demurrageDays} days × {formatMoney(dailyRate)} per day.</p>
              <p className="mt-4 border-t border-amber-200 pt-3 text-xs leading-5 text-slate-600">This is an exposure scenario, not a forecast. Contract terms, free-time rules, terminal calendars and actual events determine charges.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="plans" className="py-20 md:py-24">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <p className="mb-3 text-xs font-bold tracking-[0.18em] text-emerald-700">PILOT PLAN PREVIEW</p>
          <h2 className="text-3xl font-semibold tracking-tight text-slate-950 md:text-5xl">Start with the workload you have.</h2>
          <p className="mt-4 text-sm leading-7 text-slate-600">These are the planned tiers for the founding pilot. This page does not collect payment details or activate paid billing.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <PlanCard name="Starter" price="$0" limit="Up to 25 shipments per month" features={["Single-document extraction", "B/L, CN, invoice and packing list", "ISO 6346 checks for sea containers", "CSV export"]} />
          <PlanCard name="Growth" price="$299" limit="Up to 500 shipments per month" featured features={["Cross-document reconciliation", "White-label client tracking", "Up to 5 team members", "Starter features included"]} />
          <PlanCard name="Pro" price="$899" limit="Unlimited shipments and team members" features={["Inbound email intake at [org]@in.kyrqen.io", "Freight charge variance audit", "HS code suggestions", "Port free-time deadline alerts"]} />
        </div>
        <p className="mt-5 text-center text-xs text-slate-500">Plan entitlements are a product preview. Billing is not enabled by this page.</p>
        <div className="mt-9 flex justify-center">
          <a href="/signup" className="inline-flex min-h-12 items-center justify-center rounded-lg bg-slate-950 px-7 text-sm font-semibold text-white transition hover:bg-slate-800">Start Free Founding Pilot <span aria-hidden="true" className="ml-3">↗</span></a>
        </div>
      </section>
    </div>
  );
}

function PlanCard({
  name,
  price,
  limit,
  features,
  featured = false
}: {
  name: string;
  price: string;
  limit: string;
  features: string[];
  featured?: boolean;
}) {
  return (
    <article className={"relative rounded-2xl border p-6 " + (featured ? "border-slate-950 bg-slate-950 text-white shadow-xl" : "border-slate-200 bg-white text-slate-950 shadow-sm")}>
      {featured ? <span className="mb-4 inline-flex rounded-full bg-emerald-400 px-3 py-1 text-[10px] font-bold tracking-wide text-slate-950">MOST POPULAR</span> : <span className="mb-4 block h-6" />}
      <h3 className="text-lg font-semibold">{name}</h3>
      <p className="mt-4 text-4xl font-semibold tracking-tight">{price}<span className={"ml-1 text-sm font-normal " + (featured ? "text-slate-400" : "text-slate-500")}>/ month</span></p>
      <p className={"mt-2 min-h-10 text-xs leading-5 " + (featured ? "text-slate-300" : "text-slate-600")}>{limit}</p>
      <ul className={"mt-6 space-y-3 border-t pt-5 text-sm " + (featured ? "border-slate-700 text-slate-200" : "border-slate-200 text-slate-700")}>
        {features.map((feature) => <li key={feature} className="flex gap-2"><span aria-hidden="true" className={featured ? "text-emerald-300" : "text-emerald-700"}>✓</span><span>{feature}</span></li>)}
      </ul>
    </article>
  );
}
