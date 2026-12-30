import type { Metadata } from "next";
import Link from "next/link";
import styles from "./network.module.css";

export const metadata: Metadata = {
  title: "Global Trade Network Roadmap",
  description:
    "Kyrqen's long-range roadmap for connected trade operations, with clear dependencies, release gates and human controls.",
  alternates: { canonical: "/network" },
  openGraph: {
    type: "website",
    url: "https://kyrqenpro.vercel.app/network",
    siteName: "Kyrqen",
    title: "Kyrqen Global Trade Network",
    description:
      "A practical roadmap for connecting verified shipment evidence to trade operations, partners and decision-making."
  }
};

type Engine = {
  number: string;
  title: string;
  summary: string;
  value: string;
  dependencies: string;
  guardrail: string;
};

type EngineGroup = {
  id: string;
  eyebrow: string;
  title: string;
  intro: string;
  engines: Engine[];
};

const groups: EngineGroup[] = [
  {
    id: "capital",
    eyebrow: "CAPITAL AND PROTECTION",
    title: "Connect the shipment to financial services.",
    intro:
      "Kyrqen can prepare trusted shipment evidence for authorised institutions. Lending, insurance and money movement remain with the organisations licensed and contracted to provide them.",
    engines: [
      {
        number: "17",
        title: "Embedded trade finance and factoring",
        summary:
          "Package verified invoices, shipment records, buyer details and milestone evidence for a bank or receivables-finance partner to assess.",
        value:
          "A clearer financing application, with a traceable evidence pack and fewer repeated document requests.",
        dependencies:
          "A regulated lender or factoring institution, eligibility rules, buyer-risk checks, KYC/AML processes, receivables verification and enforceable assignment terms.",
        guardrail:
          "Kyrqen does not lend, promise an advance, approve credit or hold customer funds."
      },
      {
        number: "18",
        title: "Cargo insurance and claims evidence",
        summary:
          "Prepare shipment details for an authorised insurer or broker, then organise policy documents, sensor records and incident evidence.",
        value:
          "Less re-keying at quotation and a more complete evidence trail when an incident is reported.",
        dependencies:
          "An authorised insurer or intermediary, approved product wording, insured-value rules, policy issuance and a claims process agreed with the provider.",
        guardrail:
          "A weather, AIS or temperature alert is evidence, not automatic proof of covered loss or a guaranteed payout."
      },
      {
        number: "23",
        title: "Multi-currency treasury and FX visibility",
        summary:
          "Show currency exposure, payable dates and partner-provided FX quotes alongside the shipment's commercial record.",
        value:
          "A finance team can see the currency, amount, quote timestamp and payment status in one place.",
        dependencies:
          "A licensed bank or payment provider, supported currency corridors, firm-quote rules, settlement status APIs and clear fees.",
        guardrail:
          "Kyrqen must not represent an indicative rate as a locked rate or execute or hold funds without an authorised provider."
      }
    ]
  },
  {
    id: "compliance",
    eyebrow: "ORIGIN, COMPLIANCE AND DIGITAL RECORDS",
    title: "Make provenance and trade records easier to defend.",
    intro:
      "A connected record can make evidence easier to trace. It cannot replace a customs authority, independent assurance, a carrier or a legally recognised title-transfer system.",
    engines: [
      {
        number: "19",
        title: "Supplier origin and due-diligence shield",
        summary:
          "Link supplier tiers, origin documents, mill or farm records, declarations and audit evidence to the relevant product lot and shipment.",
        value:
          "A structured provenance file that shows what is known, what is missing, who supplied each record and when it was reviewed.",
        dependencies:
          "Supplier participation, reliable sub-tier identifiers, origin evidence, data standards, independent checks where required and jurisdiction-specific legal review.",
        guardrail:
          "A provenance tree is not proof by itself, does not guarantee border release and must never be marketed as a customs green-lane pass."
      },
      {
        number: "21",
        title: "Shipment emissions and CBAM evidence ledger",
        summary:
          "Assemble transport activity, route, mode, weight and emissions-factor inputs into a shipment-level calculation with visible assumptions.",
        value:
          "A reproducible emissions record that an operator can inspect, correct and export with its source inputs.",
        dependencies:
          "Leg-level activity data, documented calculation boundaries, maintained emissions factors, methodology versioning and independent assurance where required.",
        guardrail:
          "Do not label an estimate as exact, audited, GLEC-accredited or an official certificate unless the method and assurance support that claim. CBAM duties require separate legal and reporting validation."
      },
      {
        number: "22",
        title: "Electronic bill of lading interoperability",
        summary:
          "Connect to recognised electronic trade-document providers and display document status, control events and transfer history.",
        value:
          "A consistent view of an eBL reference and its status across the shipment workflow.",
        dependencies:
          "Carrier and eBL-provider integrations, identity controls, interoperability testing and legal recognition in the relevant jurisdictions.",
        guardrail:
          "Kyrqen cannot issue or transfer legal title merely by storing a file. The issuing system and applicable law determine legal effect."
      },
      {
        number: "26",
        title: "Customs ruling and audit research assistant",
        summary:
          "Retrieve relevant official rulings and guidance, then assemble a dated research trail with jurisdiction, classification context and source citations.",
        value:
          "A broker or compliance professional can review the source material and prepare a better-supported internal analysis.",
        dependencies:
          "Authoritative, current source collections; jurisdiction-aware retrieval; version history; citation validation; and review by a qualified customs professional or lawyer.",
        guardrail:
          "It is a research assistant, not legal counsel, a binding ruling, a customs filing service or a substitute for professional review."
      }
    ]
  },
  {
    id: "movement",
    eyebrow: "MOVEMENT, CAPACITY AND CARGO CONDITION",
    title: "Turn shipment events into earlier decisions.",
    intro:
      "Operational intelligence is useful only when its sources, timestamps, confidence and commercial consequences are visible to the person making the decision.",
    engines: [
      {
        number: "20",
        title: "Disruption intelligence and route options",
        summary:
          "Combine vessel positions, carrier schedules, port and terminal events, weather advisories and canal constraints to flag potential disruption.",
        value:
          "Compare route options by estimated arrival, transfer risk, cost, emissions and confidence before requesting a change.",
        dependencies:
          "Licensed or contractually permitted data feeds, timestamp quality, route graph, carrier schedules, capacity availability and customer-specific service rules.",
        guardrail:
          "A predicted delay is not a confirmed delay. A reroute remains a recommendation until the carrier and customer confirm it."
      },
      {
        number: "24",
        title: "Verified container-space exchange",
        summary:
          "Match eligible unused allocations with verified demand where the underlying contract permits a transfer or resale.",
        value:
          "A controlled way to discover compatible capacity and document the parties, terms and hand-off.",
        dependencies:
          "Forwarder and carrier participation, transferable slot rights, allocation checks, credit and counterparty controls, settlement terms and dispute handling.",
        guardrail:
          "No listing should imply that capacity is confirmed until the provider validates the allocation and transfer rights."
      },
      {
        number: "25",
        title: "Cold-chain and high-value cargo telemetry",
        summary:
          "Attach authorised temperature, humidity, shock and door-event feeds to the shipment timeline with device identity and calibration context.",
        value:
          "A time-stamped exception record that helps the operator contact the carrier or cargo owner sooner.",
        dependencies:
          "Compatible sensors and gateways, data-sharing permission, device maintenance, calibration records, connectivity and agreed alert thresholds.",
        guardrail:
          "A sensor event does not by itself establish cause, liability, product condition or insurance coverage."
      },
      {
        number: "29",
        title: "Demurrage evidence and carrier SLA analysis",
        summary:
          "Compare shipment milestones with the applicable booking, tariff and free-time terms, then prepare a sourced exception record.",
        value:
          "A clearer calculation of potential charges and an evidence pack for a commercial discussion or dispute.",
        dependencies:
          "Reliable terminal and carrier events, the correct contract and tariff version, free-time rules, exception codes and customer approval.",
        guardrail:
          "Kyrqen can document and calculate a position; it cannot compel a carrier to waive charges or guarantee a negotiated outcome."
      }
    ]
  },
  {
    id: "commercial",
    eyebrow: "COMMERCIAL EXECUTION AND PARTNER NETWORK",
    title: "Help operators quote, coordinate and communicate.",
    intro:
      "These workflows should remove repetitive coordination while keeping pricing assumptions, counterparty identity and consequential actions reviewable.",
    engines: [
      {
        number: "27",
        title: "Quote automation and margin controls",
        summary:
          "Turn an inbound request into a draft cost build using approved carrier, agent, drayage, brokerage and duty data.",
        value:
          "A faster, comparable quote draft with margin floors, exclusions, source timestamps and expiry terms visible before issue.",
        dependencies:
          "Current rate sources, supplier contracts, lane coverage, local charges, customs data, tax assumptions, Incoterms scope and pricing permissions.",
        guardrail:
          "A quote is not reliable when a rate, duty, origin, classification or destination charge is missing. A person must approve material assumptions."
      },
      {
        number: "28",
        title: "Verified broker and agent directory",
        summary:
          "Help forwarders discover cross-border brokers and agents with documented credentials, coverage, references and service history.",
        value:
          "A more structured hand-off with the receiving party, scope, documents shared and acceptance recorded.",
        dependencies:
          "Identity and business verification, current licences where applicable, sanctions and risk checks, references, insurance evidence and commercial agreements.",
        guardrail:
          "A directory listing is not a guarantee of competence, solvency, licence status or performance. Verification dates and limits must be visible."
      },
      {
        number: "30",
        title: "Voice-first operations copilot",
        summary:
          "Let an operator dictate a task, convert it into a structured draft and show the affected shipment, fields and intended recipients.",
        value:
          "Hands-free drafting for routine coordination, with a review screen and a searchable audit event.",
        dependencies:
          "Speech recognition, multilingual testing, role-based permissions, entity resolution, secure integrations and an action-by-action confirmation model.",
        guardrail:
          "Voice is an input method, not authorisation. Holds, amendments, filings, payments and other consequential actions require explicit confirmation."
      }
    ]
  }
];

const networkEffects = [
  {
    number: "01",
    title: "One shipment record",
    text: "A stable shipment identity connects documents, decisions and events instead of creating another disconnected spreadsheet."
  },
  {
    number: "02",
    title: "Permissioned counterparties",
    text: "A forwarder can share only the evidence needed for a hand-off, while the workspace owner keeps control of access and history."
  },
  {
    number: "03",
    title: "Verified operating history",
    text: "Confirmed milestones and adjudicated exceptions can improve future estimates. Customer data stays isolated unless aggregation and sharing are explicitly authorised."
  },
  {
    number: "04",
    title: "Useful network density",
    text: "Capacity discovery, partner referrals and connected quotes become more valuable as verified counterparties participate. Liquidity must be earned, not assumed."
  }
];

const releaseGates = [
  {
    number: "01",
    title: "Evidence foundation",
    text: "Stable shipment IDs, document provenance, event timestamps, role permissions, human approval and exportable audit history."
  },
  {
    number: "02",
    title: "Read-only integrations",
    text: "Connect approved schedules, status feeds, tariffs and sensor sources. Display data freshness, source and confidence."
  },
  {
    number: "03",
    title: "Partner transactions",
    text: "Add finance, insurance, FX and eBL workflows only through authorised providers with tested contracts and jurisdictional review."
  },
  {
    number: "04",
    title: "Permissioned network",
    text: "Introduce broker discovery and capacity matching after identity, eligibility, dispute and service-quality processes are proven."
  }
];

function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.brand} aria-label="Kyrqen home">
          <span className={styles.brandMark}>K</span>
          <span>Kyrqen</span>
        </Link>
        <nav className={styles.nav} aria-label="Global trade roadmap navigation">
          <Link href="/">Product</Link>
          <a href="#engines">Engines 17–30</a>
          <a href="#network-effects">Network model</a>
          <a href="#release-gates">Release gates</a>
        </nav>
        <Link href="/signup" className={styles.headerCta}>Start free workspace <span aria-hidden="true">→</span></Link>
      </div>
    </header>
  );
}

export default function GlobalTradeNetworkPage() {
  return (
    <main className={styles.page}>
      <Header />

      <section className={styles.hero}>
        <div className={styles.shell}>
          <p className={styles.eyebrow}><span /> GLOBAL TRADE NETWORK / LONG-RANGE ROADMAP</p>
          <div className={styles.heroGrid}>
            <div>
              <h1>Beyond documents.<br /><em>Connected trade operations.</em></h1>
              <p className={styles.heroLead}>
                Kyrqen&apos;s long-term direction is a shared evidence layer for the people, systems and decisions involved in moving goods across borders.
              </p>
              <p className={styles.heroNote}>
                This is a roadmap, not a launch announcement. Engines 17–30 are concepts under evaluation. None of the modules on this page should be treated as a live service.
              </p>
              <div className={styles.heroActions}>
                <a className={styles.primaryButton} href="#engines">Explore the 14 engines <span aria-hidden="true">↓</span></a>
                <Link className={styles.secondaryButton} href="/">See the current product <span aria-hidden="true">↗</span></Link>
              </div>
            </div>
            <aside className={styles.heroPanel}>
              <div className={styles.panelTop}>
                <span>THE OPERATING THESIS</span>
                <strong>30 / ENGINE MAP</strong>
              </div>
              <div className={styles.thesisLine}>
                <span>01</span><div><strong>Evidence</strong><small>Documents, source lines and approvals</small></div>
              </div>
              <div className={styles.thesisLine}>
                <span>02</span><div><strong>Events</strong><small>Movement, exceptions and cargo condition</small></div>
              </div>
              <div className={styles.thesisLine}>
                <span>03</span><div><strong>Partners</strong><small>Carriers, banks, insurers and brokers</small></div>
              </div>
              <div className={styles.thesisLine}>
                <span>04</span><div><strong>Decisions</strong><small>Human-reviewed actions and transactions</small></div>
              </div>
              <p className={styles.panelFoot}>A verified shipment record is the foundation. It is not a substitute for the institutions that move, insure, finance or clear the cargo.</p>
            </aside>
          </div>
          <div className={styles.factStrip}>
            <div><strong>14</strong><span>future engine concepts</span></div>
            <div><strong>4</strong><span>operating layers</span></div>
            <div><strong>0</strong><span>new live-service claims</span></div>
            <div><strong>1</strong><span>shared shipment record</span></div>
          </div>
        </div>
      </section>

      <section className={styles.foundation}>
        <div className={styles.shell}>
          <div className={styles.foundationHeader}>
            <p className={styles.eyebrow}>THE FOUNDATION</p>
            <span className={styles.liveLabel}>CURRENT PRODUCT / BETA</span>
          </div>
          <div className={styles.foundationGrid}>
            <div>
              <h2>Earn trust at the document layer first.</h2>
              <p>
                The current Kyrqen product focuses on supported freight-document intake, source-linked extraction, container validation, cross-document discrepancy review and authorised human approval.
              </p>
            </div>
            <div className={styles.foundationList}>
              <span>Document intake and extraction</span>
              <span>ISO 6346 check-digit validation</span>
              <span>Cross-document discrepancy checks</span>
              <span>Source evidence and human sign-off</span>
            </div>
          </div>
          <p className={styles.foundationFoot}>
            The modules below depend on this evidence foundation, but they are not activated by it. Each requires its own data rights, partner access, controls and validation.
          </p>
        </div>
      </section>

      <section className={styles.engines} id="engines">
        <div className={styles.shell}>
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>THE 14 NETWORK ENGINES</p>
              <h2>Each engine has a job.<br /><em>Each one has a gate.</em></h2>
            </div>
            <p>
              The numbers are retained from the original strategy outline. They are reference IDs, not a promise of launch order or completion.
            </p>
          </div>

          <nav className={styles.groupNav} aria-label="Engine categories">
            {groups.map((group) => <a key={group.id} href={"#" + group.id}>{group.eyebrow}</a>)}
          </nav>

          {groups.map((group) => (
            <section className={styles.engineGroup} id={group.id} key={group.id}>
              <div className={styles.groupHeading}>
                <div><span>{group.eyebrow}</span><h3>{group.title}</h3></div>
                <p>{group.intro}</p>
              </div>
              <div className={styles.engineGrid}>
                {group.engines.map((engine) => (
                  <article className={styles.engineCard} key={engine.number}>
                    <div className={styles.cardTop}>
                      <span>ENGINE {engine.number}</span>
                      <span className={styles.roadmapTag}>ROADMAP / NOT LIVE</span>
                    </div>
                    <h4>{engine.title}</h4>
                    <p className={styles.engineSummary}>{engine.summary}</p>
                    <div className={styles.engineDetail}>
                      <span>OPERATOR VALUE</span>
                      <p>{engine.value}</p>
                    </div>
                    <div className={styles.engineDetail}>
                      <span>REQUIRED BEFORE RELEASE</span>
                      <p>{engine.dependencies}</p>
                    </div>
                    <div className={styles.guardrail}>
                      <strong>Release guardrail</strong>
                      <p>{engine.guardrail}</p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </section>

      <section className={styles.network} id="network-effects">
        <div className={styles.shell}>
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>WHY THE NETWORK CAN COMPOUND</p>
              <h2>Trust creates the loop.<br /><em>Not artificial lock-in.</em></h2>
            </div>
            <p>
              A durable network is valuable because each participant gets better coordination and clearer evidence, not because customers are trapped or nudged into unnecessary activity.
            </p>
          </div>
          <div className={styles.networkGrid}>
            {networkEffects.map((item) => (
              <article className={styles.networkCard} key={item.number}>
                <span>{item.number}</span><h3>{item.title}</h3><p>{item.text}</p>
              </article>
            ))}
          </div>
          <div className={styles.networkPrinciple}>
            <span>THE NETWORK RULE</span>
            <p>Every cross-company hand-off must be permissioned, attributable and exportable. A customer should be able to leave with its own records.</p>
          </div>
        </div>
      </section>

      <section className={styles.release} id="release-gates">
        <div className={styles.shell}>
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>BUILD ORDER</p>
              <h2>Build the rails<br /><em>before the transactions.</em></h2>
            </div>
            <p>
              This sequence reduces the risk of building expensive marketplace or financial features before the underlying shipment data and partner relationships are dependable.
            </p>
          </div>
          <div className={styles.releaseGrid}>
            {releaseGates.map((item) => (
              <article className={styles.releaseCard} key={item.number}>
                <span>PHASE {item.number}</span><h3>{item.title}</h3><p>{item.text}</p>
              </article>
            ))}
          </div>
          <div className={styles.commercialReality}>
            <div>
              <span className={styles.eyebrow}>COMMERCIAL REALITY</span>
              <h3>Enterprise value is proven in operations.</h3>
            </div>
            <p>
              A credible business model can combine workspace subscriptions, shipment-volume pricing, enterprise integrations and premium support. Financial, insurance, FX or transaction-related revenue must be structured with authorised partners and reviewed against applicable rules. No revenue, savings or market-share forecast is implied by this roadmap.
            </p>
          </div>
        </div>
      </section>

      <section className={styles.closing}>
        <div className={styles.shell}>
          <p className={styles.eyebrow}>START WITH WHAT CAN BE VERIFIED</p>
          <h2>Draft first. Verify next.<br /><em>Connect only when ready.</em></h2>
          <p>Explore the current document-review product, or return to the main site for the public demo and beta details.</p>
          <div className={styles.heroActions}>
            <Link className={styles.primaryButton} href="/">View Kyrqen product <span aria-hidden="true">→</span></Link>
            <Link className={styles.secondaryButton} href="/security">Review security overview <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.shell}>
          <Link href="/" className={styles.brand}><span className={styles.brandMark}>K</span><span>Kyrqen</span></Link>
          <nav aria-label="Footer navigation">
            <Link href="/">Product</Link><Link href="/security">Security</Link><Link href="/pricing">Pricing</Link><Link href="/docs">Docs</Link>
          </nav>
          <small>© 2026 Kyrqen · Roadmap concepts are not live services.</small>
        </div>
      </footer>
    </main>
  );
}
