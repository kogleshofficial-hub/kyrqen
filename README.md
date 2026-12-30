# Kyrqen

**Freight paperwork, made operational.**

Kyrqen is an early-stage document-first workspace for freight operations. It combines auditable local PDF text parsing, optional hosted AI extraction, freight-specific validation and shipment discrepancy checks.

The long-term direction is an intelligence layer for global trade. The current application is a prototype; it is not autonomous customs processing or a certified enterprise freight platform.

## Current capabilities

- Next.js App Router, TypeScript and Tailwind CSS.
- Supabase email/password authentication with cookie-based server-side sessions.
- Organization workspaces, role-based membership and PostgreSQL row-level security.
- Private Supabase Storage for uploaded PDF source documents.
- Authenticated PDF upload with a 4 MiB size limit and PDF signature validation.
- SHA-256 document fingerprints.
- Local PDF text extraction using `unpdf`, followed by deterministic freight-field parsing and page/line evidence.
- Heading and file-name classification for Bills of Lading, Consignment Notes, Delivery Orders, Air Waybills, Commercial Invoices, Packing Lists and Customs Declarations.
- Label-driven fields for credit notes, purchase orders, proforma invoices, certificates of origin, arrival notices, booking confirmations, shipping instructions and proof-of-delivery records.
- AI-assisted commercial line-item candidates and document-specific fields when a compatible provider is configured.
- Optional structured AI extraction through Groq or OpenRouter.
- ISO 6346 container-number check-digit validation.
- Cross-document discrepancy checks for mismatched parties and numeric fields.
- Explicit human approval/rejection status for each extracted document.
- Transactional approval gate: no shipment is created or linked during extraction; an authorized owner/admin/ops operator must approve a complete document first.
- Database-side completeness checks and a second ISO 6346 check-digit validation before approval writes a shipment.
- Authenticated PDF downloads using short-lived signed URLs.
- Read-only supplier/shipper evidence profiles derived from linked shipment, operator-reviewed document and open-discrepancy records.
- A conservative supplier document-handling signal index with explicit sample thresholds, workspace separation and published methodology.
- A carrier invoice evidence ledger that compares one-to-one recorded quote and vendor invoice lines, suppresses ambiguous matches, and prepares unsent clarification drafts.
- A pass-through cost-recovery queue that separates unbilled amounts by currency and requires a customer invoice reference before an operator records billing completion.

### Pass-through cost-recovery limits

The recovery queue reflects ledger entries whose direction is `pass_through`. It does not decide whether a cost is contractually recoverable, generate or send a customer invoice, reconcile an external accounting system, or collect payment. An authorized operator must check the customer contract and source evidence before recording the customer invoice reference. Currency totals are not converted or combined.

### Carrier invoice audit limits

The invoice audit compares only charge entries manually recorded in the workspace ledger. A variance is calculated only when exactly one quote and one vendor invoice match the same tenant, shipment, compatible charge category, ISO currency and normalized description. It does not ingest carrier rate cards, contracts, GPS or terminal gate events, does not adjudicate an invoice, and does not block a payment. Dispute text is an unsent operator draft.

### Supplier intelligence limits

The supplier signals view groups the shipper value recorded on a shipment within its own workspace. A shipper is not necessarily the manufacturer, seller or contractual supplier. The score is suppressed until a profile has at least three linked shipments and five approved/rejected documents. It measures only internal document-review and unresolved discrepancy signals. It is not a supplier rating, default probability, legal conclusion or attribution of cause. Delivery punctuality, late-invoice patterns, independent factory audits, supplier master data and external references are not yet connected.

## Technology

- Node.js 24+
- Next.js 16.4.6 / React 19.3.1
- TypeScript 5.9
- Tailwind CSS 4
- Supabase PostgreSQL, Auth and private Storage
- `unpdf` 1.8.0 for local PDF text extraction
- Groq API (optional; current model: `openai/gpt-oss-120b`)
- OpenRouter API (optional fallback; current router: `openrouter/free`)
- Zod 4

## Local setup

1. Install Node.js 24 or newer.
2. Copy `.env.example` to `.env.local`.
3. Set the Supabase URL and publishable key for the Kyrqen Supabase project.
4. Optionally configure a server-side Groq or OpenRouter API key.
5. Install dependencies and start the app.

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`.

### Environment variables

| Variable | Purpose | Exposure |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Browser-safe |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key; RLS remains mandatory | Browser-safe |
| `GROQ_API_KEY` | Optional Groq inference provider; tried first | Server-only secret |
| `OPENROUTER_API_KEY` | Optional OpenRouter fallback provider | Server-only secret |
| `NEXT_PUBLIC_APP_URL` | Exact public origin for same-origin checks and auth redirects | Browser-safe |

The current upload route does **not** call Cloudflare Workers AI or OpenAI. It checks `GROQ_API_KEY` and `OPENROUTER_API_KEY`. The old Cloudflare variables in earlier setup notes were stale and are not used by this route.

Never put provider keys or a Supabase secret/service-role key in a `NEXT_PUBLIC_` variable. Never commit `.env.local`, paste secrets into issues or send keys in chat.

## How the AI extraction pipeline works

1. **The PDF is parsed locally first.** Kyrqen uses `unpdf` to read the embedded text layer. The current parser supports 1–40 pages and up to 32,000 extracted text characters.
2. **Local rules create a traceable baseline.** Freight-specific labels and patterns extract fields such as bill-of-lading references, parties, ports, container numbers, weights and trade terms. Source-line evidence is retained for fields matched locally.
3. **A hosted model is optional.** When configured, Kyrqen sends the extracted PDF text (not the raw PDF bytes) to the selected provider and asks for a strict structured response.
4. **Groq is attempted first.** The current model ID is `openai/gpt-oss-120b`.
5. **OpenRouter is the fallback.** The current model route is `openrouter/free`, which selects an available free model compatible with the request.
6. **Local rules remain the fallback.** If no provider key is configured, or provider extraction fails, Kyrqen keeps the deterministic local result instead of blocking document intake.

When both keys are configured, Groq is tried first. Groq's API is usage-priced; it can incur charges. OpenRouter's free router has changing model availability, rate limits and capacity constraints. “Free” does not mean unlimited or guaranteed availability. Review each provider's current terms, privacy controls, pricing and usage limits before enabling it.

Kyrqen does not train or own the underlying foundation model. It uses external model inference when a provider is configured, with Kyrqen-specific prompts, schema validation and freight rules. Provider results are suggestions that must be checked against the original source document.

**Privacy:** without provider keys, PDF text stays in Kyrqen's server-side parsing path. When a provider key is configured, the extracted text is sent to that provider. Freight documents may contain personal and commercially sensitive information. Do not upload real customer documents unless the organization has authorised the processing and the applicable data-handling terms are in place.

## Supabase setup

The `.env.example` contains the Supabase project URL assigned to Kyrqen. Confirm that the dashboard project reference is `mtbbpzxcznywlwfnznhf` before applying migrations.

The core schema migration is:

`supabase/migrations/20261114000100_kyrqen_core.sql`

Apply migrations only to the intended Kyrqen Supabase project. They create application tables, row-level security policies and the private Storage bucket.

In Supabase Auth settings, configure the Site URL and redirect URLs for local development and the actual production domain. The production origin must match the deployed Vercel domain.

## PDF intake

`POST /api/extract` accepts multipart form data containing:

- `file`: a PDF, maximum 4 MiB.
- `organizationId`: the destination workspace UUID.
- Header `x-kyrqen-request: 1`, sent by the same-origin dashboard UI.

The route verifies the Supabase user, checks organization membership and role, validates the PDF signature, stores the original in private Storage, calculates a SHA-256 fingerprint, and registers the pending document through an authenticated workspace-scoped database RPC. Authenticated clients do not receive direct document or shipment write privileges. A database trigger serializes and rejects duplicate SHA-256 fingerprints within the same organization across document ingestion paths. Historical duplicate rows are preserved for manual reconciliation; they are not silently deleted.

Scanned/image-only PDFs without an embedded text layer are not automatically OCR-processed in this release. They remain private and require OCR/manual review; Kyrqen must not imply that a scan was successfully read. Larger PDFs must be split into smaller, authorised documents within the published limits.

The extraction route never creates or links a shipment. It stores the source PDF, structured extraction and field evidence with review status pending. An authorized owner, admin or operations user must approve the document before the database transaction creates or links a shipment. Supporting trade records (credit notes, purchase orders, proforma invoices, certificates, arrival notices, booking confirmations, shipping instructions and proof-of-delivery records) must first be linked to an existing shipment in the same workspace through a separately authorized database RPC; they cannot create a shipment. Approval is blocked when the extraction is incomplete, required fields are missing, a package count is not a whole number, net weight exceeds gross weight, or a container number fails the ISO 6346 check digit. A rejection does not create a shipment. Existing linked records created before this gate are not automatically removed or rewritten. Do not treat extraction or validation as an authoritative customs, carrier or financial record; an operator must verify the values against the source documents.

## Verification

Run:

```bash
npm ci --no-audit --no-fund
npm test
npm run lint
npm run typecheck
npm run build
```

Before any real customer pilot, test separate workspaces and users, verify that cross-workspace reads and downloads are blocked, test role permissions, and run the Supabase Security and Performance Advisors.

## Operational and privacy limits

- The upload throttle is a best-effort database count, not a distributed rate limiter.
- Extraction is synchronous and intended for small prototype documents, not high-volume ingestion.
- OCR for scanned/image-only files, malware scanning, durable job queues, retry/dead-letter handling, comprehensive end-to-end tenant-isolation tests and formal incident procedures are not yet implemented.
- Deterministic parsing currently extracts labelled document fields; line-item extraction is AI-assisted only when a compatible provider is configured. AI line items must be verified against the original invoice or credit note.
- Provider uptime, rate limits, model availability and inference quality can change.
- AI output can be wrong. ISO 6346 check digits and discrepancy rules are validation signals, not proof of shipment identity, legal compliance or customs status.
- Row-level security and private Storage are important controls; they do not constitute SOC 2 certification or a guarantee of security.

Do not use confidential customer freight documents in development. A pilot involving company data requires the company's written permission, appropriate data-handling terms and an adult/guardian to participate in any formal agreements.

## Product truth

No customer count, extraction accuracy, time savings, shipment volume, carrier integration, ERP integration, security certification or revenue is claimed. Those claims require measured evidence and completed integrations.
