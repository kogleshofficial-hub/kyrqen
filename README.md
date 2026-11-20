# Kyrqen

**Deterministic Intelligence for Global Trade.**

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
- Optional structured AI extraction through Groq, OpenRouter and Cloudflare Workers AI, with local deterministic fallback.
- Tenant-scoped SHA-256 duplicate detection before repeat PDF storage.
- ISO 6346 container-number check-digit validation.
- Cross-document discrepancy checks for mismatched parties and numeric fields.
- Explicit human approval/rejection status for each extracted document.
- Transactional approval gate: no shipment is created or linked during extraction; an authorized owner/admin/ops operator must approve a complete document first.
- Database-side completeness checks and a second ISO 6346 check-digit validation before approval writes a shipment.
- Authenticated PDF downloads using short-lived signed URLs.
- Authenticated three-document reconciliation across approved Bills of Lading, Commercial Invoices and Packing Lists, with persisted comparison snapshots.
- Container-set discrepancy detection between Bills of Lading and Packing Lists.
- Generic, audit-logged shipment CSV export for authorized workspace roles; customer-specific ERP/EDI mappings are not included.
- Public-safe tracking pages issued from 256-bit random capability tokens; only token hashes are stored and only allow-listed shipment fields/events are exposed.
- Postmark-compatible inbound email webhook for PDF attachments, authenticated with a server-only webhook secret and routed by each workspace's inbound alias.
- Field-level evidence-strength labels (high, medium, unverified, not present) and source snippets. These are evidence categories, not calibrated probability percentages.

## Technology

- Node.js 24+
- Next.js 16.4.6 / React 19.3.1
- TypeScript 5.9
- Tailwind CSS 4
- Supabase PostgreSQL, Auth and private Storage
- `unpdf` 1.8.0 for local PDF text extraction
- Groq API (optional; current model: `openai/gpt-oss-120b`)
- OpenRouter API (optional second provider; current router: `openrouter/free`)
- Cloudflare Workers AI (optional third provider; current model: `@cf/meta/llama-3.1-8b-instruct`)
- Zod 4

## Local setup

1. Install Node.js 24 or newer.
2. Copy `.env.example` to `.env.local`.
3. Set the Supabase URL and publishable key for the Kyrqen Supabase project.
4. Optionally configure server-side Groq, OpenRouter and/or Cloudflare Workers AI credentials.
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
| `OPENROUTER_API_KEY` | Optional OpenRouter second provider | Server-only secret |
| `CLOUDFLARE_API_TOKEN` | Optional Cloudflare Workers AI third provider | Server-only secret |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account identifier used in the Workers AI endpoint | Server-only configuration |
| `NEXT_PUBLIC_APP_URL` | Exact public origin for same-origin checks and auth redirects | Browser-safe |

| `POSTMARK_INBOUND_WEBHOOK_TOKEN` | Shared HTTP authentication secret for the inbound-email webhook | Server-only secret |
| `KYRQEN_INBOUND_EMAIL_DOMAIN` | Inbound recipient domain, default `in.kyrqen.io` | Server-only configuration |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side Supabase key used only by the inbound webhook | Server-only secret |

The upload route tries configured providers in this order: Groq, OpenRouter, then Cloudflare Workers AI. If none is configured or each provider fails validation, deterministic local parsing remains the fallback. Cloudflare is selected only when both `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are present.

Never put provider keys or a Supabase secret/service-role key in a `NEXT_PUBLIC_` variable. Never commit `.env.local`, paste secrets into issues or send keys in chat.

For inbound email, configure the Postmark inbound webhook to send the provider's JSON payload to `POST /api/webhooks/inbound-email` and authenticate it with the same `POSTMARK_INBOUND_WEBHOOK_TOKEN` using HTTP Bearer or Basic auth. Point your mail domain's MX/DNS routing at your configured inbound-email provider and use the exact `KYRQEN_INBOUND_EMAIL_DOMAIN`. The webhook supports the Postmark-style attachment payload; it does not provision DNS, mailbox routing or a provider account. The inbound path stores the PDF and runs deterministic local parsing; it does not run hosted AI inference. Scanned/image-only attachments remain pending manual review.

## How the AI extraction pipeline works

1. **The PDF is parsed locally first.** Kyrqen uses `unpdf` to read the embedded text layer. The current parser supports 1–40 pages and up to 32,000 extracted text characters.
2. **Local rules create a traceable baseline.** Freight-specific labels and patterns extract fields such as bill-of-lading references, parties, ports, container numbers, weights and trade terms. Source-line evidence is retained for fields matched locally.
3. **A hosted model is optional.** When configured, Kyrqen sends the extracted PDF text (not the raw PDF bytes) to the selected provider and asks for a strict structured response.
4. **Groq is attempted first.** The current model ID is `openai/gpt-oss-120b`.
5. **OpenRouter is the second provider.** The current model route is `openrouter/free`, which selects an available free model compatible with the request.
6. **Cloudflare Workers AI is the third provider.** The current model is `@cf/meta/llama-3.1-8b-instruct`; Cloudflare documents this model as supporting JSON mode. Responses are still parsed and schema-validated locally because JSON mode does not guarantee compliance with every schema. [Cloudflare JSON mode documentation](https://developers.cloudflare.com/workers-ai/features/json-mode/).
7. **Local rules remain the final fallback.** If no provider key is configured, or provider extraction fails, Kyrqen keeps the deterministic local result instead of blocking document intake.

Groq's developer-tier `llama-3.3-70b-versatile` model was retired on 2026-08-16, so Kyrqen uses the provider's documented `openai/gpt-oss-120b` replacement. Groq can incur usage charges. OpenRouter's free router and Cloudflare's Workers AI free allocation have changing rate, capacity and usage limits; Cloudflare Workers AI has account- and plan-dependent usage allowances; do not assume that a configured provider will always be free or unlimited. “Free” does not mean unlimited or guaranteed availability. Review each provider's current terms, privacy controls, pricing and usage limits before enabling it.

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

The route verifies the Supabase user, checks organization membership and role, validates the PDF signature, stores the original in private Storage, records a SHA-256 fingerprint, and extracts the fields.

Scanned/image-only PDFs without an embedded text layer are not automatically OCR-processed. They need manual review. Larger PDFs must be split into smaller, authorised documents within the published limits.

The extraction route computes a SHA-256 fingerprint, checks for the same content within the workspace before storing a repeat copy, and stores the source PDF, structured extraction, provider metadata and field evidence with review status pending. Historical duplicate records are retained; this check does not merge or delete previous records. The database grants draft insert/update access only to the fields used by intake. Direct client writes to shipment records and approval columns are revoked; the approval transaction runs through a hardened, membership-checking database function. An authorized owner, admin or operations user must approve the document before the database transaction creates or links a shipment. Approval is blocked when the extraction is incomplete, required fields are missing, a package count is not a whole number, net weight exceeds gross weight, or a container number fails the ISO 6346 check digit. A rejection does not create a shipment. Existing linked records created before this gate are not automatically removed or rewritten. Do not treat extraction or validation as an authoritative customs, carrier or financial record; an operator must verify the values against the source documents.

## Added workflow endpoints

- `POST /api/reconcile` — authenticated operator endpoint for exactly one approved Bill of Lading, Commercial Invoice and Packing List already linked to a shipment. It persists a reconciliation snapshot and upserts discrepancy findings.
- `POST /api/tracking/issue` — issues or rotates a client tracking capability URL for an approved shipment. The raw 256-bit token is returned once; only its SHA-256 digest is stored.
- `GET /track/[public_token]` — public, noindex tracking page. It exposes a restricted shipment projection and allow-listed milestones, not workspace access or confidential commercial fields.
- `GET /api/shipments/[shipmentId]/export?format=csv` — role-gated, audit-logged generic CSV export, available only after an approved source document is linked. It is not a certified EDI message or a pre-mapped CargoWise/SAP integration.
- `POST /api/webhooks/inbound-email` — authenticated Postmark-compatible inbound PDF attachment receiver. Requires server-side webhook and Supabase service credentials.

The additive schema upgrade is provided as both `supabase/migrations/final_production_schema.sql` (requested handoff name) and `supabase/migrations/20261119000100_final_production_schema.sql` (timestamped Supabase migration). It must be applied **after** the existing Kyrqen core, evidence, approval-gate and least-privilege migrations. It is not a blank-project bootstrap and it does not replace the prior migrations.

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
- Malware scanning, OCR, durable job queues, retry/dead-letter handling, an in-place editable field-correction studio, comprehensive end-to-end tenant isolation tests and formal incident procedures are not yet implemented.
- Provider uptime, rate limits, model availability and inference quality can change.
- AI output can be wrong. ISO 6346 check digits and discrepancy rules are validation signals, not proof of shipment identity, legal compliance or customs status.
- Row-level security and private Storage are important controls; they do not constitute SOC 2 certification or a guarantee of security.

Do not use confidential customer freight documents in development. A pilot involving company data requires the company's written permission, appropriate data-handling terms and an adult/guardian to participate in any formal agreements.

## Product truth

No customer count, extraction accuracy, time savings, shipment volume, carrier integration, ERP integration, security certification or revenue is claimed. Those claims require measured evidence and completed integrations.
