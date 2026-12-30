# Kyrqen Global Trade Network Roadmap

Status: strategic roadmap only. Engines 17–30 are not represented as live services.

## Strategic thesis

Kyrqen should expand from a document-first workspace into a connected trade-operations evidence layer. The durable asset is a permissioned shipment record that links source documents, verified events, operational decisions and partner references. Kyrqen should integrate with licensed or authoritative providers rather than pretend to replace banks, insurers, carriers, customs authorities or legally recognised electronic trade-document systems.

The numbers 17–30 are retained from the supplied strategy outline. They are reference IDs, not delivery order.

## Engine register

| Engine | Proposed capability | Release prerequisites | Non-negotiable boundary |
|---|---|---|---|
| 17 | Embedded trade finance and factoring | Regulated lender, underwriting, KYC/AML, receivable verification, assignment terms | Kyrqen does not lend, approve credit or hold funds. |
| 18 | Cargo insurance and claims evidence | Authorised insurer/intermediary, approved product wording, policy and claims integrations | Telemetry is evidence, not automatic proof of a covered claim. |
| 19 | Supplier origin and due diligence | Supplier-tier data, origin evidence, traceability standards, legal review | No guaranteed customs release or green-lane status. |
| 20 | Disruption intelligence and route options | Permitted AIS, schedule, port, weather and carrier-capacity data | Recommendations are not confirmed bookings or reroutes. |
| 21 | Shipment emissions and CBAM evidence | Leg-level activity data, versioned factors, documented method and assurance where required | Estimates are not exact or official certificates without substantiation. |
| 22 | Electronic bill of lading interoperability | Recognised eBL provider, carrier links, identity and jurisdictional legal recognition | Storing a file does not issue an eBL or transfer title. |
| 23 | FX and treasury visibility | Licensed bank/payment provider, firm-quote and settlement APIs | No unlicensed money movement or unsupported locked-rate claims. |
| 24 | Verified capacity exchange | Transferable contractual rights, carrier participation, allocation and counterparty checks | A listing is not confirmed space until validated. |
| 25 | Cold-chain and high-value telemetry | Compatible sensors, permissioned feeds, calibration and connectivity | A sensor alert does not establish cause, liability or coverage. |
| 26 | Customs ruling and audit research | Current official sources, jurisdiction-aware citations and professional review | Research aid only, not legal counsel or a binding ruling. |
| 27 | Quote automation and margin controls | Maintained rates, vendor tariffs, duty assumptions, Incoterms scope and approvals | Missing or stale inputs must remain visible; material quotes need approval. |
| 28 | Broker and agent directory | Identity, licence and risk checks, references, insurance and commercial terms | Verification has a date and scope; listing is not a performance guarantee. |
| 29 | Demurrage evidence and SLA analysis | Terminal/carrier events, applicable contract/tariff, free-time logic | Evidence and calculations do not compel a waiver or settlement. |
| 30 | Voice operations copilot | Speech recognition, permissions, entity resolution, audit trail and confirmations | Voice is not authority; consequential actions require explicit confirmation. |

## Network effects: the permissioned compounding loop

1. **One shipment identity.** The same shipment reference connects documents, milestones, findings and decisions.
2. **Counterparty reuse.** A forwarder can share a scoped evidence packet with an importer, broker, agent or service provider without losing control of the source record.
3. **Verified operating history.** Confirmed milestones and human-adjudicated exceptions improve future estimates. Tenant data stays isolated unless aggregation and sharing are explicitly authorised.
4. **Network utility.** Quote comparisons, partner discovery and capacity matching become more useful as verified participants join. Liquidity and quality must be earned and measured.

This should create convenience and trust, not artificial lock-in. Cross-company hand-offs must be permissioned, attributable and exportable.

## Recommended build order

### Phase 1: Evidence foundation
- Stable shipment identifiers and event provenance.
- Clear data source, timestamp, confidence and correction history.
- Organisation roles, least-privilege access and tenant-isolation tests.
- Human approval for consequential shipment changes.
- Exportable audit history and customer-controlled sharing.

### Phase 2: Read-only data integrations
- Carrier and vessel status feeds.
- Port and terminal milestone sources.
- Rate and tariff imports with freshness labels.
- Sensor event adapters.
- Data-quality monitoring and source attribution.

### Phase 3: Authorised partner rails
- Finance and factoring application hand-off.
- Insurer quotation, policy and claims evidence.
- Bank/PSP FX quote and settlement status.
- eBL-provider interoperability.
- Legal, contractual, privacy and security review before production use.

### Phase 4: Permissioned network services
- Broker and agent directory with verification lifecycle.
- Contract-permitted capacity discovery.
- Cross-company shipment hand-off and consent controls.
- Dispute and service-quality processes.

### Phase 5: Assisted execution
- Quote drafting with source-linked costs and approval.
- Carrier performance and demurrage evidence packs.
- Voice task drafting with role checks and explicit confirmation.
- Monitoring, audit and incident response at enterprise scale.

## Commercial model

Potential revenue streams include workspace subscriptions, shipment-volume pricing, enterprise integrations and premium support. Finance, insurance, FX or other transaction-related revenue must be structured with authorised partners and reviewed against applicable rules. A feature list is not evidence of market demand, revenue, savings or enterprise readiness.

## Launch gate for every engine

Do not label an engine live until:
- A real provider or authoritative data source is connected under valid terms.
- The workflow has documented permissions, failure handling and audit events.
- The output has clear source, timestamp, limitations and confidence.
- Security, privacy and tenant-isolation tests pass.
- A representative pilot has been completed and its results are measured.
- Claims on the website match what the deployed code actually does.
