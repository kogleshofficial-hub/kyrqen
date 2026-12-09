# Kyrqen

**Freight paperwork, made operational.**

Kyrqen is an early-stage freight document verification workspace. The intake path uses deterministic local PDF text parsing, browser-side OCR evidence, freight-specific validation and shipment discrepancy checks.

The long-term direction is an intelligence layer for global trade. The current application is an early-stage product. It is not autonomous customs processing or a certified enterprise freight platform.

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

The document intake route does not send extracted text to external structured extraction APIs. It uses local deterministic rules and source evidence.\n\nNever put provider keys or a Supabase secret/service-role key in a `NEXT_PUBLIC_` variable. Never commit `.env.local`, paste secrets into issues or send keys in chat.

## Deterministic document processing

1. **The source PDF is parsed locally on the application server.** Kyrqen uses `unpdf` to read embedded text. The parser keeps source-line evidence for fields matched by deterministic freight rules.
2. **Scanned pages are handled in the browser.** Local OCR produces text candidates and page coordinates. Low-text pages remain subject to direct operator inspection.
3. **Freight rules validate extracted values.** Checks include ISO 6346 container digits, supported reference formats, weight ordering and cross-document discrepancy signals where source values are available.
4. **The result remains a draft.** Extraction does not create or link a shipment. An authorized operator must review the source and approve through the transactional database gate.

The current intake route does not call external structured extraction providers. Original source files are stored in a private Supabase Storage bucket. Hosting and storage providers remain subject to their service terms and configuration.
 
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

Scanned pages are processed with browser-side OCR where supported. OCR output remains a candidate and requires an operator to compare it with the source page. Larger PDFs must be split into smaller, authorised documents within the published limits.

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
- Deterministic parsing currently extracts labelled document fields; line-item extraction depends on the local deterministic patterns available for the document format. Verify each extracted row against the original invoice or credit note.
- Deterministic parsing only identifies fields covered by its current rules. Unrecognized layouts require manual review.
- Extracted values can be incomplete or incorrect. ISO 6346 check digits and discrepancy rules are validation signals, not proof of shipment identity, legal compliance or customs status.
- Row-level security and private Storage are important controls; they do not constitute SOC 2 certification or a guarantee of security.

Do not use confidential customer freight documents in development. A pilot involving company data requires the company's written permission, appropriate data-handling terms and an adult/guardian to participate in any formal agreements.

## Product truth

No customer count, extraction accuracy, time savings, shipment volume, carrier integration, ERP integration, security certification or revenue is claimed. Those claims require measured evidence and completed integrations.
