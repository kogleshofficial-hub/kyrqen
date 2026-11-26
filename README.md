# Kyrqen

**Freight paperwork, made operational.**

Kyrqen is an early-stage document-first workspace for freight operations. It combines auditable local PDF text parsing, optional hosted AI extraction, freight-specific validation and shipment discrepancy checks.

The long-term direction is an intelligence layer for global trade. The current application is a prototype; it is not autonomous customs processing or a certified enterprise freight platform.

## Current capabilities

- Next.js App Router, TypeScript and Tailwind CSS.
- Supabase email/password authentication with cookie-based server-side sessions.
- Organization workspaces, role-based membership and PostgreSQL row-level security.
- Private Supabase Storage for uploaded PDF and image source documents.
- Authenticated PDF, JPEG, PNG and WEBP upload with a 15 MB size limit and binary signature validation.
- SHA-256 document fingerprints.
- Local PDF text extraction using `unpdf`, followed by deterministic freight-field parsing and page/line evidence.
- Seven supported freight document classes: Bill of Lading, commercial invoice, packing list, customs declaration, road consignment note, delivery order and air waybill.
- Scanned PDF and image OCR through optional Groq Vision or OpenRouter vision inference. OCR of scanned PDFs is capped at the first three pages per upload request.
- A split-screen review editor with evidence snippets, manual field correction and document-type override. Draft corrections still require the existing transactional approval action.
- Optional structured AI extraction through Groq or OpenRouter.
- ISO 6346 container-number check-digit validation.
- Cross-document discrepancy checks for mismatched parties and numeric fields.
- Explicit human approval/rejection status for each extracted document.
- Transactional approval gate: no shipment is created or linked during extraction; an authorized owner/admin/ops operator must approve a complete document first.
- Database-side completeness checks and a second ISO 6346 check-digit validation before approval writes a shipment.
- Authenticated inline previews and downloads using short-lived signed URLs.
- Finance-only quote-to-invoice charge audits with saved line-item variances and a dispute email draft.
- Advisory six-digit HS-code screening with missing-origin, Incoterms, weight and dangerous-goods review flags.
- Active-shipment free-time tracking based on a recorded ETA and configured free-time days, with an estimated demurrage deadline and urgency sorting.

## Technology

- Node.js 24+
- Next.js 16.4.6 / React 19.3.1
- TypeScript 5.9
- Tailwind CSS 4
- Supabase PostgreSQL, Auth and private Storage
- `unpdf` 1.8.0 and `pdfjs-dist` 6.1.200 for local PDF parsing and page rendering
- `@napi-rs/canvas` 1.1.1 for Node-side rendering of scanned PDF pages
- Groq API (optional; structured text model: `openai/gpt-oss-120b`; vision OCR model: `qwen/qwen3.8-27b`)
- OpenRouter API (optional fallback; current router: `openrouter/free`, subject to model capability and availability)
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

1. **The PDF is parsed locally first.** Kyrqen uses `unpdf` to read the embedded text layer. The current parser supports 1-40 pages and up to 32,000 extracted text characters.
2. **Local rules create a traceable baseline.** Freight-specific labels and patterns extract fields such as bill-of-lading references, parties, ports, container numbers, weights and trade terms. Source-line evidence is retained for fields matched locally.
3. **Scanned content uses a separate OCR step.** When a PDF has fewer than 60 readable embedded-text characters, Kyrqen renders at most the first three pages and sends those page images to the configured vision provider. Uploaded JPEG, PNG and WEBP files are sent to vision OCR as a single image.
4. **Structured extraction is optional.** When configured, Kyrqen sends the text transcription to the selected text provider and asks for a strict structured response.
5. **Groq is attempted first.** Structured text extraction uses `openai/gpt-oss-120b`; vision OCR uses `qwen/qwen3.8-27b`.
6. **OpenRouter is the fallback.** The route uses `openrouter/free`. Vision capability, free model availability, rate limits and capacity can vary; a provider error is reported and does not silently produce an OCR result.
7. **Local parsing remains the fallback for searchable documents.** If text extraction fails, Kyrqen retains the original file for manual review. A scanned file cannot be OCR-processed without a configured vision key.

When both keys are configured, Groq is tried first. Groq's API is usage-priced; it can incur charges. OpenRouter's free router has changing model availability, rate limits and capacity constraints. “Free” does not mean unlimited or guaranteed availability. Review each provider's current terms, privacy controls, pricing and usage limits before enabling it.

Kyrqen does not train or own the underlying foundation model. It uses external model inference when a provider is configured, with Kyrqen-specific prompts, schema validation and freight rules. Provider results are suggestions that must be checked against the original source document.

**Privacy:** without provider keys, PDF text stays in Kyrqen's server-side parsing path. When a provider key is configured, the extracted text is sent to that provider. Freight documents may contain personal and commercially sensitive information. Do not upload real customer documents unless the organization has authorised the processing and the applicable data-handling terms are in place.

## Supabase setup

The `.env.example` contains the Supabase project URL assigned to Kyrqen. Confirm that the dashboard project reference is `mtbbpzxcznywlwfnznhf` before applying migrations.

The core schema migration is:

`supabase/migrations/20261114000100_kyrqen_core.sql`

The organization inbound-email alias migration is:

`supabase/migrations/20261114083100_kyrqen_inbound_alias_entropy.sql`

It creates the private alias-generation trigger for organizations.

The V5 revenue-protection and free-time migration is:

`supabase/migrations/v5_margin_and_demurrage.sql`

Apply it after the core migrations. It adds shipment ETA/free-time and transport metadata columns, a deadline calculation trigger, an organization-scoped invoice-audit line-item table and a finance-role-only audit RPC. The migration is additive; verify the target project reference and review the Supabase migration result before enabling the new dashboard controls.

The V7 zero-trust hardening migration is:

`supabase/migrations/20261126120000_v7_zero_trust_hardening.sql`

It adds active membership state, operator and auditor roles, forced RLS boundaries, same-workspace extraction and shipment-document relations, a hash-chained append-only audit log, monthly shipment quotas, critical-finding approval blocks, 60-second signed document access and expiring public tracking tokens. The new private `freight-documents` bucket accepts PDF, PNG, JPEG and WebP files up to 15 MB. Existing source files retain their original bucket reference.

The V7 migration was syntax-checked against the connected PostgreSQL 17 schema inside a transaction that was rolled back. The live database has not been changed by this check. Review the SQL, confirm the project reference and take an appropriate backup before applying it. The `is_founding_partner` column defaults to false. Grant founding-partner status explicitly through a trusted administrative process.

In Supabase Auth settings, configure the Site URL and redirect URLs for local development and the actual production domain. The production origin must match the deployed Vercel domain.

## PDF intake

`POST /api/extract` accepts multipart form data containing:

- `file`: a PDF, JPEG, PNG or WEBP file, maximum 15 MB. The route checks the binary header and rejects a declared MIME type that does not match the actual file.
- Header `x-kyrqen-request: 1`, sent by the same-origin dashboard UI.
- PDFs must contain 1 to 40 pages. Searchable PDF text is parsed locally; if fewer than 60 readable characters are available, OCR attempts the first three pages only. Later pages are not processed in that request and the review warning calls this out.

The dashboard sets the active workspace through a server action. The action verifies the signed-in user's active membership and stores the selected workspace UUID in an HttpOnly, SameSite cookie. The extraction API ignores multipart organization IDs and derives the workspace only from that server-set cookie. It then checks the active membership and upload role again, validates file signature and size, stores the original in the private `freight-documents` bucket under an organization UUID prefix, records a SHA-256 fingerprint and extracts the fields.

Scanned PDFs and uploaded images can use the configured vision OCR path. If no vision provider key is configured or the provider is unavailable, the original file remains stored privately and requires manual review. For scanned PDFs, only the first three pages are OCR-processed per request; a longer document receives an explicit warning that later pages were not processed. Larger files must be split into smaller, authorised documents within the published limits.

The extraction route never creates or links a shipment. It stores the original source, structured extraction and field evidence with review status pending. An authorized owner, admin, operations user or operator must approve the document before the database transaction creates or links a shipment. Approval uses the V7 atomic RPC, which checks active workspace membership, quota and unresolved critical findings before linking the document and recording the audit event. Approval is blocked when the extraction is incomplete, required fields are missing, a package count is not a whole number, net weight exceeds gross weight, or a container number fails the ISO 6346 check digit. A rejection does not create a shipment. Existing linked records created before this gate are not automatically removed or rewritten. Do not treat extraction or validation as an authoritative customs, carrier or financial record; an operator must verify the values against the source documents.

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

- The upload route uses a database-backed sliding-window limit of 20 extraction requests per workspace per minute. Operators share the same workspace limit.
- Extraction is synchronous and intended for small prototype documents, not high-volume ingestion.
- OCR is provider-dependent, limited to three scanned PDF pages per request and is not a guarantee of accurate recognition.
- Malware scanning, durable job queues, retry/dead-letter handling, comprehensive end-to-end tenant isolation tests and formal incident procedures are not yet implemented.
- Charge audits compare values entered by an authorized finance user. They do not yet parse detailed quote or invoice line items automatically from source documents.
- HS codes are preliminary six-digit suggestions. Customs classification depends on product composition, function, origin, destination tariff rules and current official schedules. A qualified customs professional must confirm the result.
- Demurrage deadlines are estimates from the ETA and free-time days entered by an operator. Terminal agreements, local calendars and actual arrival/discharge events can change the deadline.
- Provider uptime, rate limits, model availability and inference quality can change.
- AI output can be wrong. ISO 6346 check digits and discrepancy rules are validation signals, not proof of shipment identity, legal compliance or customs status.
- V7 adds FORCE ROW LEVEL SECURITY to organization-scoped tables, active-member checks, restrictive tenant policies, role-specific destructive permissions and UUID-prefix checks on the new private bucket. Signed document links expire after 60 seconds. Public tracking tokens are stored as SHA-256 hashes, expire within 30 days and return only a fixed shipment-status field allowlist.
- The existing `shipment-documents` bucket remains private for previously stored files. New authenticated intake uses `freight-documents`.
- These controls are layered safeguards. They do not prove that every cross-tenant attack has been independently penetration-tested. They do not constitute SOC 2 certification or a guarantee of security.

Do not use confidential customer freight documents in development. A pilot involving company data requires the company's written permission, appropriate data-handling terms and an adult/guardian to participate in any formal agreements.

## Product truth

No customer count, extraction accuracy, time savings, shipment volume, carrier integration, ERP integration, security certification or revenue is claimed. Those claims require measured evidence and completed integrations.
