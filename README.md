# Kyrqen

**Freight paperwork, made operational.**

Kyrqen is a document-first trade operations workspace. Its initial product foundation converts uploaded freight PDFs into structured shipment records that authorized logistics teams can review.

The long-term vision is an intelligence layer for global trade. That is a direction, not a claim that autonomous trade operations are already delivered. The application in this repository is an early, working foundation—not a claim that autonomous customs processing, carrier integrations, customer pilots, security certification or payment rails already exist.

## Implemented in this foundation

- Next.js App Router with TypeScript and Tailwind CSS 4.
- Supabase email/password authentication using cookie-based SSR sessions.
- Workspace creation; the creator is assigned the owner role by a database trigger.
- Multi-tenant organizations, memberships, shipments, documents, tracking events and audit logs.
- PostgreSQL RLS policies and a private Storage bucket scoped by organization UUID.
- Authenticated PDF upload, SHA-256 file fingerprinting, local PDF text extraction through unpdf, deterministic freight-field parsing, optional Cloudflare Workers AI extraction and Zod validation.
- Human-review state when required shipment fields are missing.
- Shipment dashboard with exact total counts, recent records and a document register.
- Authenticated PDF downloads through short-lived signed URLs; private Storage objects are never made public.

## Stack

- Node.js 24+
- Next.js 16.4.6 / React 19.3.1
- TypeScript 5.9
- Tailwind CSS 4
- Supabase PostgreSQL, Auth and private Storage
- Cloudflare Workers AI (optional open-weight inference on a bounded free daily allowance)
- unpdf 1.8.0 for local PDF text extraction
- Zod 4

## Local setup

The production app is hosted; you do not need a local computer to use the deployed Kyrqen website. For contributors running the project locally:

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env.local`.
3. Configure the Supabase project. Cloudflare Workers AI variables are optional for PDF uploads and required only for AERO chat and hosted AI extraction.
4. Install packages and start the app.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Required environment variables:

| Variable | Purpose | Exposure |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Browser-safe |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key | Browser-safe; RLS remains mandatory |
| `CLOUDFLARE_ACCOUNT_ID` | Optional Cloudflare account ID used for Workers AI | Server only |
| `CLOUDFLARE_API_TOKEN` | Optional Workers AI API token with the required Workers AI permissions | Server only |
| `AERO_MODEL` | Cloudflare-hosted open-weight chat model; default `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Server only |
| `KYRQEN_EXTRACTION_MODEL` | Optional separate Workers AI model for PDF field extraction; defaults to `AERO_MODEL` | Server only |
| `NEXT_PUBLIC_APP_URL` | Exact app origin for auth callback and origin checks | Browser-safe |

Never add a Supabase secret/service-role key or the Cloudflare API token to a `NEXT_PUBLIC_` variable. Never commit `.env.local`.

### Enable the free-quota AI runtime

1. A parent or guardian must own and manage the Cloudflare account and approve its terms and settings. Cloudflare's services are not intended for people under 18.
2. In the Cloudflare dashboard, open **Workers & Pages → Workers AI** and note the account ID shown there.
3. Create an account API token restricted to the **Workers AI Read** and **Workers AI Write** permissions. Keep the token private.
4. In the Vercel project's **Settings → Environment Variables**, add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` to the environments used by the deployment. Mark the token as a secret/encrypted value. Set `AERO_MODEL` and `KYRQEN_EXTRACTION_MODEL` to the model IDs shown above.
5. Redeploy the same branch/commit after adding the variables. AERO chat requires these settings. PDF uploads do not: without them, Kyrqen uses local deterministic text extraction and clearly labels that no AI model was used.

Do not paste the Cloudflare token into GitHub source files, an issue, an email, or a chat message. Add it only in the hosting provider's encrypted environment-variable settings.

**Hosting-plan warning:** the connected Vercel team currently reports the Hobby plan. Vercel's current terms restrict Hobby to personal or non-commercial use. Kyrqen is intended as a B2B business product, so do not use a Hobby deployment to host commercial client pilots. Before inviting logistics companies, move to hosting whose terms allow the intended business use. Cloudflare Workers is a possible route to evaluate, but this repository has not yet been migrated to it.

**Free-plan boundary:** Cloudflare currently includes 10,000 Workers AI neurons per day on its Free Workers plan. When the allowance is reached, further AI operations fail until the daily reset; Kyrqen does not automatically upgrade the account or switch to a billable third-party provider. This is a limited pilot allowance, not unlimited free production capacity. Keep the Cloudflare account on the Free plan and do not enable paid upgrades or prepaid credits unless an adult account owner has reviewed and approved that decision.

## Supabase project setup

The `.env.example` contains the project URL supplied for Kyrqen. Confirm that the Supabase Dashboard you use actually owns project reference `mtbbpzxcznywlwfnznhf` before applying the migration. The database migration is additive, but it creates application types, tables, policies and a Storage bucket; do not point it at another product's database.

Install/use the Supabase CLI, authenticate, link the project and apply the tracked migration:

```bash
npx supabase login
npx supabase link --project-ref mtbbpzxcznywlwfnznhf
npx supabase db push
```

The migration is at `supabase/migrations/20261114000100_kyrqen_core.sql`.

The Data API must expose `public` for the app's table queries. The `private` schema is intentionally not exposed. The migration grants only the required table/column privileges to `authenticated` and relies on RLS for row isolation.

In Supabase Auth settings, configure the Site URL and redirect URLs:

- `http://localhost:3000`
- `http://localhost:3000/auth/callback`
- `https://kyrqen.io`
- `https://kyrqen.io/auth/callback`

Add your deployed Vercel origin and callback URL when you configure the deployment. Email confirmation behavior depends on your Supabase Auth settings.

## Extraction flow

`POST /api/extract` accepts `multipart/form-data` with:

- `file`: a PDF file, maximum 4 MiB.
- `organizationId`: the target organization UUID.
- Header `x-kyrqen-request: 1` (sent by the included same-origin UI).

The route verifies the Supabase user, checks organization membership and role, validates the PDF signature, writes it to the private bucket, creates a document record, and records a SHA-256 fingerprint. If Cloudflare Workers AI is configured, the route can convert the PDF to Markdown and request structured extraction from an open-weight model. If Workers AI is not configured or its request fails, Kyrqen uses `unpdf` on the server to read the PDF text layer and applies deterministic label/format rules. Zod validates either result before any shipment record is created or linked.

A missing/uncertain value is not invented. If a required field is absent, the document is marked `needs_review`; a shipment is only created automatically when a carrier tracking number is clearly extracted. Existing shipments with the same tracking number within the same organization are linked rather than overwritten.

The deterministic fallback supports PDFs with an embedded readable text layer, up to 40 pages and 32,000 extracted characters. Scanned image-only PDFs require OCR, which is not enabled in this release; they are retained for manual review and never guessed. Container IDs are checked against ISO 6346 before the document can be marked complete. A check-digit match only proves arithmetic consistency, not that the container exists.

**External processing disclosure:** when Cloudflare Workers AI is configured and selected, PDF bytes and/or extracted text are sent to Cloudflare for AI processing. When the deterministic fallback is used, the PDF is parsed inside the Kyrqen application server and no PDF content is sent to an AI provider. Private Supabase Storage does not by itself establish a customer-approved retention or processing policy. Do not upload confidential customer documents until the organisation has approved any external processing and reviewed provider terms, data controls and customer permissions.

## AERO AI assistant

AERO is Kyrqen's branded, logistics-focused assistant. This release runs an open-weight model hosted by Cloudflare Workers AI. The model is selected by `AERO_MODEL`; by default it is `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. AERO calls only Cloudflare Workers AI in this release; it does not send requests to OpenAI, Anthropic, Google AI or other third-party model APIs. The Cloudflare account token is an infrastructure credential, not a paid per-token provider API key.

Implemented in this release:

- Workspace membership is verified on every chat request.
- Conversation ownership is per authenticated user, even inside a shared organization.
- Conversations and messages are stored in dedicated tables with RLS and explicit Data API grants; users can delete their own conversations and cascade-delete the associated messages.
- Assistant output is streamed to the browser and persisted only after a complete response.
- User messages, saved history and model output are bounded; a best-effort per-user message throttle is applied.
- The AI has no tools or direct ability to change shipments, documents, members, payments or external systems.
- The system prompt reflects Kyrqen's verified capabilities and instructs the assistant not to invent shipment facts, claim live data access or present uncertain trade determinations as authoritative.
- A user can explicitly opt in per message to a bounded, read-only snapshot of up to 30 recent shipments, 30 document-status records and 50 tracking events. This uses the authenticated Supabase client and existing row-level security.
- Each workspace snapshot access is recorded in `audit_logs` before the data is sent to Workers AI. If audit logging fails, the snapshot is not sent.
- The snapshot excludes PDF bytes, original filenames, storage paths, contact emails/phone numbers, public tracking secrets and raw extracted document payloads.

Apply the additive migration `supabase/migrations/20261116000100_aero_ai.sql` to the same Supabase project used by Kyrqen before using AERO. The migration creates only the AERO conversation and message tables; it does not alter the existing freight workflow. The follow-up migration `20261116000200_aero_conversation_owner_index.sql` adds the supporting owner index.

AERO chat sends conversation history to the configured Cloudflare Workers AI model. When a user checks the per-message workspace-data option, it also sends the bounded snapshot described above. If Cloudflare is not configured, AERO chat remains unavailable; the PDF upload flow has a separate deterministic fallback. The model is hosted by Cloudflare, not on Kyrqen-owned hardware. The Cloudflare Free plan has a fixed daily allowance of 10,000 neurons; usage beyond that allowance is rejected on the Free plan. No automatic paid provider fallback is configured.

This is not a foundation model trained from scratch by Kyrqen. Kyrqen owns the product identity, workflow integration, system instructions, access controls, data model and user experience; the base model is an open-weight model hosted by Cloudflare. A later phase can migrate these same interfaces to infrastructure controlled by Kyrqen when compute resources are available. Do not treat a successful deployment as evidence of model quality, trade compliance or customer readiness.

## Verification commands

```bash
npm run lint
npm run typecheck
npm run build
```

Before accepting real customer records, also test at least two separate test organizations and two users. Confirm that a member of organization A cannot read organization B's rows or Storage objects, and test viewer/finance/ops permissions with real authenticated JWT sessions. Run Supabase Security and Performance Advisors after applying the migration.

## Operational limits and known follow-up work

This first version deliberately caps a PDF at 4 MiB. The extraction route runs synchronously and has a 60-second function ceiling. It makes two Workers AI calls (PDF-to-Markdown conversion and structured field extraction), so the free daily allowance may be consumed quickly during repeated tests. For customer-scale ingestion, use direct signed uploads or resumable uploads into private Storage, then queue extraction with idempotent jobs, retry/dead-letter handling and durable rate limiting. Vercel's request-body limit makes increasing this route's file size alone unsafe.

The current upload throttle is best-effort and database-count based; it is not a distributed rate limiter. The first extraction workflow does not perform malware scanning, PDF page-count limits, duplicate-document suppression, cross-document reconciliation, field confidence scoring or human approval workflows. Do not process sensitive customer documents until contractual permissions, data-processing terms, retention expectations and incident procedures are understood.

Cloudflare Workers AI processing is external to the Kyrqen database and private Storage. The deterministic PDF parser does not send the PDF to Cloudflare. Review Cloudflare's current data usage terms and retention controls before enabling external AI processing for confidential customer paperwork.

RLS and private Storage policies are controls, not a SOC 2 certification. Certification requires a scoped security program, evidence, operating controls and an independent audit.

## Product truth

No customer count, shipment volume, extraction accuracy, processing-time benchmark, savings metric, carrier connection, ERP integration, payment feature or security certification is claimed by this repository. Those claims require measured evidence and completed integrations.
