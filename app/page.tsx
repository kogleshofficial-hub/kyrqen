import type { Metadata } from "next";
import Link from "next/link";
import { MarketingWorkbench } from "@/components/MarketingWorkbench";

export const metadata: Metadata = {
  title: "Kyrqen | Freight document operations",
  description: "Extract freight document data, review source evidence and reconcile shipment records before an operator approves them."
};

const capabilities = [
  {
    number: "01",
    title: "Document intake",
    body: "Read Bills of Lading, road Consignment Notes, invoices, Delivery Orders, packing lists, Air Waybills and customs declarations."
  },
  {
    number: "02",
    title: "Field evidence",
    body: "Keep the original source, its SHA-256 fingerprint, extracted fields and source snippets together for operator review."
  },
  {
    number: "03",
    title: "Shipment reconciliation",
    body: "Compare references, parties, weights, packages and container identifiers across related documents. Route differences to review."
  },
  {
    number: "04",
    title: "Human approval",
    body: "An authorized workspace operator reviews the draft. The database transaction creates or links a shipment only after approval."
  },
  {
    number: "05",
    title: "Free-time monitoring",
    body: "Track an estimated free-time deadline from the recorded arrival estimate and operator-entered free-time allowance."
  },
  {
    number: "06",
    title: "Client visibility",
    body: "Share a restricted public tracking page with approved milestones, route references and carrier details."
  }
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#FAFAFA] text-[#0F172A]">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-3" aria-label="Kyrqen home">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-950 text-lg font-bold text-white">K</span>
            <span className="text-xl font-semibold tracking-tight">kyrqen</span>
          </Link>
          <nav className="hidden items-center gap-8 text-xs font-medium text-slate-600 md:flex" aria-label="Main navigation">
            <a href="#workbench" className="transition hover:text-slate-950">Workbench</a>
            <a href="#operations" className="transition hover:text-slate-950">Operations</a>
            <a href="#plans" className="transition hover:text-slate-950">Plans</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="hidden min-h-10 items-center rounded-lg px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:inline-flex">Sign in</Link>
            <Link href="/signup" className="inline-flex min-h-10 items-center rounded-lg bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-slate-800">Start Free Pilot <span aria-hidden="true" className="ml-2">↗</span></Link>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-7xl gap-12 px-5 pb-20 pt-16 md:grid-cols-[1.03fr_0.97fr] md:items-center md:pb-28 md:pt-24">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[10px] font-bold tracking-[0.14em] text-emerald-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            FREIGHT DOCUMENT OPERATIONS
          </div>
          <h1 className="max-w-2xl text-5xl font-semibold leading-[1.04] tracking-[-0.055em] text-slate-950 sm:text-6xl lg:text-[68px]">Stop re-typing shipping PDFs by hand.</h1>
          <p className="mt-7 max-w-xl text-base leading-8 text-slate-600">
            Drop in a Bill of Lading, Consignment Note, commercial invoice, or packing list. Kyrqen extracts container numbers, weights, ports, and HS codes, checks for cross-document mismatches, and gives your team a verified draft to approve.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className="inline-flex min-h-12 items-center justify-center rounded-lg bg-slate-950 px-6 text-sm font-semibold text-white shadow-sm hover:bg-slate-800">Start Free Founding Pilot <span aria-hidden="true" className="ml-3">↗</span></Link>
            <a href="#workbench" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-800 hover:border-slate-500">Test the document workbench</a>
          </div>
          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[11px] text-slate-500">
            <span>Private source files</span>
            <span>Operator approval required</span>
            <span>Workspace-scoped access</span>
          </div>
        </div>

        <div className="relative">
          <div className="absolute -inset-4 rounded-[28px] bg-gradient-to-br from-slate-200/70 via-transparent to-emerald-100/70 blur-2xl" />
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.10)]">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <p className="font-mono text-[9px] font-bold tracking-[0.16em] text-slate-500">DOCUMENT REVIEW / 000184</p>
                <h2 className="mt-1 text-sm font-semibold">Shipment source record</h2>
              </div>
              <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-mono text-[9px] font-bold text-amber-800">NEEDS REVIEW</span>
            </div>
            <div className="grid grid-cols-2 gap-px bg-slate-200 p-px">
              <div className="bg-white p-5">
                <p className="font-mono text-[9px] tracking-wide text-slate-500">SOURCE FILE</p>
                <div className="mt-4 flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                  <span className="grid h-9 w-8 place-items-center rounded bg-rose-50 font-mono text-[9px] font-bold text-rose-700">PDF</span>
                  <span className="min-w-0"><strong className="block truncate text-xs">bill-of-lading.pdf</strong><small className="text-[9px] text-slate-500">Original retained</small></span>
                </div>
                <p className="mt-5 font-mono text-[9px] leading-5 text-slate-400">SHA-256</p>
                <p className="break-all font-mono text-[9px] leading-5 text-slate-600">8cf1b9d2...7a41</p>
              </div>
              <div className="bg-white p-5">
                <p className="font-mono text-[9px] tracking-wide text-slate-500">EXTRACTED FIELDS</p>
                <div className="mt-4 space-y-3">
                  <FieldPreview label="B/L reference" value="MEDUSG123456" state="verified" />
                  <FieldPreview label="Gross weight" value="18,420 kg" state="review" />
                  <FieldPreview label="Container" value="MSCU1234566" state="verified" />
                  <FieldPreview label="Destination" value="MYPKG" state="verified" />
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4">
              <div><p className="text-xs font-semibold text-slate-800">Source-backed draft</p><p className="mt-1 text-[10px] text-slate-500">Review fields before writing the shipment.</p></div>
              <span className="rounded-lg bg-slate-950 px-4 py-2.5 text-[10px] font-semibold text-white">Approve after review</span>
            </div>
          </div>
        </div>
      </section>

      <div className="border-y border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-5 px-5 py-6 text-center sm:grid-cols-4">
          <TrustStat value="7" label="freight document types" />
          <TrustStat value="SHA-256" label="source file fingerprint" />
          <TrustStat value="RLS" label="tenant data isolation" />
          <TrustStat value="Human" label="approval before shipment write" />
        </div>
      </div>

      <MarketingWorkbench />

      <section id="operations" className="border-y border-slate-200 bg-white py-20 md:py-24">
        <div className="mx-auto max-w-7xl px-5">
          <div className="mb-10 max-w-3xl">
            <p className="mb-3 text-xs font-bold tracking-[0.18em] text-emerald-700">OPERATING CONTROLS</p>
            <h2 className="text-3xl font-semibold tracking-tight text-slate-950 md:text-5xl">A record that can be checked before it is trusted.</h2>
            <p className="mt-4 text-sm leading-7 text-slate-600">Kyrqen keeps extraction, validation, reconciliation and approval as separate steps. An extracted value is a draft until an authorized operator accepts it.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {capabilities.map((item) => (
              <article key={item.number} className="rounded-xl border border-slate-200 bg-[#FAFAFA] p-6 transition hover:border-slate-400 hover:bg-white">
                <span className="font-mono text-xs font-semibold text-emerald-700">{item.number}</span>
                <h3 className="mt-7 text-base font-semibold text-slate-950">{item.title}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-600">{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-8 px-5 py-20 md:grid-cols-2 md:items-center md:py-24">
        <div>
          <p className="mb-3 text-xs font-bold tracking-[0.18em] text-emerald-700">SECURITY AND REVIEW</p>
          <h2 className="text-3xl font-semibold tracking-tight text-slate-950 md:text-4xl">The source stays attached to the decision.</h2>
        </div>
        <div className="space-y-4 text-sm leading-7 text-slate-600">
          <p>Documents are stored in a private bucket and checked against the signed-in user&apos;s workspace membership. Database policies scope records by organization.</p>
          <p>SHA-256 fingerprints identify the stored source file. Field evidence links extracted values to snippets where available. A container check digit is a format check, not proof of container ownership.</p>
          <p>The approval function repeats key checks inside a database transaction. Saving edits alone does not create or link a shipment.</p>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-8 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900"><span className="grid h-7 w-7 place-items-center rounded-md bg-slate-950 text-xs text-white">K</span>kyrqen</Link>
          <span>Freight document operations. Source evidence before approval.</span>
          <div className="flex gap-5"><Link href="/login" className="hover:text-slate-900">Sign in</Link><Link href="/signup" className="hover:text-slate-900">Founding pilot</Link></div>
        </div>
      </footer>
    </main>
  );
}

function FieldPreview({ label, value, state }: { label: string; value: string; state: "verified" | "review" }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9px] text-slate-500">{label}</span>
        <span className={"rounded-full px-2 py-0.5 font-mono text-[8px] " + (state === "verified" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>{state === "verified" ? "MATCHED" : "REVIEW"}</span>
      </div>
      <p className="mt-1 break-words font-mono text-[11px] font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function TrustStat({ value, label }: { value: string; label: string }) {
  return <div className="min-w-0"><p className="font-mono text-base font-semibold text-slate-950 sm:text-lg">{value}</p><p className="mt-1 text-[10px] text-slate-500 sm:text-xs">{label}</p></div>;
}
