import Link from "next/link";
import { LandingCommandDemo } from "@/components/landing-command-demo";

const steps = [
  {
    number: "01",
    title: "Ingest the source",
    description: "Bring Bills of Lading, commercial invoices and packing lists into a private, organization-scoped document register."
  },
  {
    number: "02",
    title: "Verify with evidence",
    description: "Extract structured fields, preserve source-line evidence, validate container check digits and surface cross-document differences."
  },
  {
    number: "03",
    title: "Approve deliberately",
    description: "An authorized operator reviews the draft. Incomplete or inconsistent data remains a draft; it does not silently become a shipment."
  },
  {
    number: "04",
    title: "Share the operational view",
    description: "Create a scoped client tracking link from an approved shipment and share a current status update without exposing internal records."
  }
];

const safeguards = [
  {
    title: "Organization-scoped access",
    description: "Authenticated workspaces, role checks, PostgreSQL row-level security and private document storage."
  },
  {
    title: "Evidence before confidence",
    description: "Source snippets and parser evidence are preserved. Unverified model output is labelled for operator review."
  },
  {
    title: "Approval is a database boundary",
    description: "Shipment creation and document linking occur through a transactional approval workflow, not during extraction."
  },
  {
    title: "Public links disclose less",
    description: "Client tracking uses a capability token hash and a deliberately limited public projection—not direct access to workspace tables."
  }
];

export default function HomePage() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#FAFAFA] text-[#0F172A]">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Kyrqen home">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-950 text-lg font-black text-white">K</span>
            <span className="text-[19px] font-semibold tracking-[-0.06em] text-slate-950">kyrqen</span>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex" aria-label="Main navigation">
            <a href="#platform" className="transition hover:text-slate-950">Platform</a>
            <a href="#workflow" className="transition hover:text-slate-950">Workflow</a>
            <a href="#trust" className="transition hover:text-slate-950">Trust model</a>
            <a href="#demo" className="transition hover:text-slate-950">Interactive demo</a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <Link href="/login" className="hidden min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 sm:inline-flex">Sign in</Link>
            <Link href="/signup" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-slate-950 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">
              Start a workspace <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
      </header>

      <section className="relative isolate border-b border-slate-200 bg-white">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_78%_20%,rgba(16,185,129,0.08),transparent_34%),linear-gradient(to_right,rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.08)_1px,transparent_1px)] bg-[size:auto,48px_48px,48px_48px]" />
        <div className="mx-auto grid max-w-7xl gap-12 px-4 pb-16 pt-16 sm:px-6 sm:pb-20 sm:pt-20 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-16 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              Deterministic Intelligence for Global Trade
            </div>
            <h1 className="mt-7 max-w-3xl text-[clamp(2.75rem,6vw,5.4rem)] font-semibold leading-[0.98] tracking-[-0.075em] text-slate-950">
              Catch document mismatches <span className="text-slate-500">before you approve a shipment.</span>
            </h1>
            <p className="mt-7 max-w-xl text-base leading-8 text-slate-600 sm:text-lg">
              Kyrqen turns Bills of Lading, invoices and packing lists into structured shipment drafts, compares the evidence between documents, and gives authorized teams a controlled path to approval and client updates.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/signup" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-slate-950 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">
                Create a workspace <span aria-hidden="true">↗</span>
              </Link>
              <a href="#demo" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition hover:border-slate-400 hover:bg-slate-50">
                Explore the workbench <span aria-hidden="true">↓</span>
              </a>
            </div>
            <p className="mt-5 max-w-lg text-xs leading-6 text-slate-500">
              Built for freight forwarders, customs brokers and logistics operations teams. Extraction is a reviewable draft—not a customs decision or carrier confirmation.
            </p>
          </div>

          <div className="relative">
            <div className="absolute -inset-4 -z-10 rounded-[28px] bg-emerald-100/70 blur-2xl" />
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_28px_80px_-45px_rgba(15,23,42,0.45)]">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Operations / shipment draft</p>
                  <h2 className="mt-1 text-sm font-semibold text-slate-950">Document evidence workspace</h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                  <span aria-hidden="true">◷</span> Review required
                </span>
              </div>
              <div className="grid gap-0 sm:grid-cols-[0.9fr_1.1fr]">
                <div className="border-b border-slate-200 bg-slate-50 p-5 sm:border-b-0 sm:border-r">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Source documents</span>
                    <span className="font-mono text-[10px] text-slate-500">03</span>
                  </div>
                  <div className="mt-4 space-y-2.5">
                    {["Bill of Lading.pdf", "Commercial Invoice.pdf", "Packing List.pdf"].map((name, index) => (
                      <div key={name} className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-slate-100 text-[9px] font-extrabold text-slate-600">PDF</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-slate-800">{name}</p>
                          <p className="mt-1 text-[10px] text-slate-500">{index === 0 ? "Evidence extracted" : "Awaiting reconciliation"}</p>
                        </div>
                        <span className={index === 0 ? "text-emerald-700" : "text-slate-400"} aria-label={index === 0 ? "Source evidence available" : "Not yet reconciled"}>{index === 0 ? "✓" : "○"}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-5 rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Document fingerprint</p>
                    <p className="mt-2 break-all font-mono text-[10px] leading-5 text-slate-600">sha256 · 7f2a…source-bound</p>
                    <p className="mt-2 text-[10px] text-slate-500">Illustrative interface only</p>
                  </div>
                </div>

                <div className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Structured fields</span>
                    <span className="font-mono text-[10px] text-slate-500">DRAFT</span>
                  </div>
                  <div className="mt-4 space-y-3">
                    {[
                      ["Origin", "Yantian · CNYTN"],
                      ["Destination", "Port Klang · MYPKG"],
                      ["Container", "MSCU5492810"],
                      ["Gross weight", "18,830 kg"]
                    ].map(([label, value]) => (
                      <div key={label} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                        <span className="text-xs text-slate-500">{label}</span>
                        <span className="text-right font-mono text-xs font-semibold text-slate-800">{value}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                      <span aria-hidden="true">!</span> Operator verification
                    </div>
                    <p className="mt-1.5 text-[11px] leading-5 text-amber-900/80">Source snippet and container check-digit validation are reviewed before an approval can create or link a shipment.</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between rounded-lg bg-slate-950 px-3 py-3 text-white">
                    <span className="text-[11px] font-semibold">Approval gate</span>
                    <span className="rounded-md bg-white/10 px-2 py-1 font-mono text-[9px] uppercase tracking-wide text-slate-200">Human action required</span>
                  </div>
                </div>
              </div>
            </div>
            <p className="mt-3 text-center text-[10px] text-slate-400">Illustrative interface · not a live shipment or customer record</p>
          </div>
        </div>
      </section>

      <section id="platform" className="border-b border-slate-200 bg-[#FAFAFA]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-px px-4 py-4 sm:grid-cols-4 sm:px-6 lg:px-8">
          {[
            ["01", "Private document intake"],
            ["02", "Evidence-backed drafts"],
            ["03", "Transactional approval"],
            ["04", "Scoped client tracking"]
          ].map(([number, label]) => (
            <div key={number} className="flex items-center gap-3 px-2 py-3 sm:px-5">
              <span className="font-mono text-xs font-semibold text-emerald-700">{number}</span>
              <span className="text-xs font-semibold leading-5 text-slate-700 sm:text-sm">{label}</span>
            </div>
          ))}
        </div>
      </section>

      <section id="demo" className="bg-slate-950 py-16 text-white sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">Interactive product preview</p>
              <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-[-0.055em] text-white sm:text-4xl">See the workflow before connecting your documents.</h2>
            </div>
            <p className="max-w-md text-sm leading-6 text-slate-300">The sandbox runs on synthetic example data. It does not upload a PDF, contact an AI provider or create a shipment record.</p>
          </div>
          <LandingCommandDemo />
        </div>
      </section>

      <section id="workflow" className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">A controlled operating loop</p>
              <h2 className="mt-4 text-3xl font-semibold leading-tight tracking-[-0.06em] text-slate-950 sm:text-4xl">From paperwork to a decision your team can stand behind.</h2>
              <p className="mt-5 max-w-md text-sm leading-7 text-slate-600">The value is not another place to store PDFs. It is a traceable path from source document to structured draft, reconciliation finding, authorized approval and a shareable client status.</p>
            </div>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {steps.map((step) => (
                <article key={step.number} className="grid gap-3 py-6 sm:grid-cols-[76px_1fr] sm:gap-5">
                  <span className="font-mono text-sm font-semibold text-emerald-700">{step.number}</span>
                  <div>
                    <h3 className="text-lg font-semibold tracking-tight text-slate-950">{step.title}</h3>
                    <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-600">{step.description}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-slate-50 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Reconciliation across the document set</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.06em] text-slate-950 sm:text-4xl">One shipment. Three documents. One review queue.</h2>
            <p className="mt-4 text-sm leading-7 text-slate-600">Kyrqen compares available identifiers and values between the Bill of Lading, Commercial Invoice and Packing List, so the team can investigate differences before relying on the operational record.</p>
          </div>
          <div className="mt-9 grid gap-3 md:grid-cols-3">
            {[
              ["B/L ↔ Packing List", "Container set, gross and net weight, package count and measurement."],
              ["Invoice ↔ Packing List", "Package-count comparisons and captured commercial fields."],
              ["Across the document set", "Party-name differences and review findings tied to their source documents."]
            ].map(([title, description], index) => (
              <article key={title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <span className="font-mono text-xs font-semibold text-emerald-700">0{index + 1}</span>
                <h3 className="mt-4 text-base font-semibold text-slate-950">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
              </article>
            ))}
          </div>
          <p className="mt-5 text-xs leading-6 text-slate-500">Discrepancy rules are data-quality signals, not legal determinations, customs clearance decisions or proof of cargo identity.</p>
        </div>
      </section>

      <section id="trust" className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-9 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Designed around data boundaries</p>
              <h2 className="mt-4 text-3xl font-semibold tracking-[-0.06em] text-slate-950 sm:text-4xl">Make the system explain what it knows—and what it does not.</h2>
              <p className="mt-5 max-w-md text-sm leading-7 text-slate-600">Kyrqen keeps extraction, verification and operational approval separate. Tenant access, source evidence and audit events are part of the workflow—not a badge on the marketing page.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {safeguards.map((item, index) => (
                <article key={item.title} className="rounded-xl border border-slate-200 bg-white p-5">
                  <span className="font-mono text-xs font-semibold text-emerald-700">0{index + 1}</span>
                  <h3 className="mt-3 text-base font-semibold text-slate-950">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>
                </article>
              ))}
            </div>
          </div>
          <p className="mt-7 max-w-4xl text-xs leading-6 text-slate-500">Security controls are implementation measures, not a claim of SOC 2 certification, legal compliance certification or immunity from security incidents. Customer documents should only be processed with the organization&apos;s authorization and appropriate provider/data-processing terms.</p>
        </div>
      </section>

      <section className="bg-slate-950 py-16 text-white sm:py-20">
        <div className="mx-auto flex max-w-7xl flex-col gap-7 px-4 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">Start with the documents</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.06em] sm:text-4xl">Give every freight decision a source, a reviewer and a record.</h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-slate-300">Create a workspace and start with a controlled document intake process. Expand the workflow as your team and operating requirements grow.</p>
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <Link href="/signup" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-slate-950 transition hover:bg-slate-100">Start free workspace ↗</Link>
            <Link href="/login" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-slate-600 px-5 text-sm font-semibold text-white transition hover:bg-white/10">Sign in</Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-7 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-slate-950 text-xs font-bold text-white">K</span>
            kyrqen
          </Link>
          <span>Deterministic Intelligence for Global Trade.</span>
          <span>© {new Date().getFullYear()} Kyrqen</span>
        </div>
      </footer>
    </main>
  );
}
