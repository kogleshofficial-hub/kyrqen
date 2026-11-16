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
- Authenticated PDF upload, SHA-256 file fingerprinting, local PDF text extraction, deterministic freight-field parsing, optional Cloudflare Workers AI extraction and Zod validation.
- Human-review state when required shipment fields are missing.
- Shipment dashboard with exact total counts, recent records and a document register.
- Authenticated PDF downloads through short-lived signed URLs; private Storage objects are never made public.

## Stack

- Node.js 24+
- Next.js 16.4.6 / React 19.3.1
- TypeScript 5.9
- Tailwind CSS 4
- Supabase PostgreSQL, Auth and private Storage
- Cloudflare Workers AI (optional hosted inference with a bounded free daily allowance)
- unpdf 1.8.0 for local PDF text extraction
- Zod 4

## Local setup

1. Install Node.js 24 or newer.
2. Copy `.env.example` to `.env.local`.
3. Fill in the Supabase publishable key. Cloudflare Workers AI is optional; without it, text-based PDFs use local deterministic extraction.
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
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID used for optional Workers AI | Server only |
| `CLOUDFLARE_API_TOKEN` | Optional Workers AI token with Workers AI Write permission | Server only |
| `KYRQEN_EXTRACTION_MODEL` | Optional hosted model; default `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Server only |
| `NEXT_PUBLIC_APP_URL` | Exact app origin for auth callback and origin checks | Browser-safe |

Never add a Supabase secret/service-role key or Cloudflare API token to a `NEXT_PUBLIC_` variable. Never commit `.env.local`.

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

## Optional Cloudflare Workers AI

Cloudflare Workers AI is optional for PDF uploads. Without its token, the application reads the PDF's embedded text layer on the Kyrqen server and applies deterministic field rules; PDF content is not sent to an AI provider. When configured, the route sends the PDF to Cloudflare's Markdown Conversion endpoint and uses the selected hosted model for structured extraction.

The Cloudflare account ID from the dashboard URL supplied for this project is set as the code default. Create a Cloudflare API token restricted to **Workers AI Write** and add it to the Vercel project's encrypted server-side environment as `CLOUDFLARE_API_TOKEN`. The token must never be placed in a `NEXT_PUBLIC_` variable or committed to source control. Redeploy after adding it. The account ID is configurable through `CLOUDFLARE_ACCOUNT_ID` if the account changes.

Cloudflare currently provides 10,000 Workers AI neurons per day on the Free Workers plan. The daily allowance resets at 00:00 UTC; once reached, additional AI operations fail until reset. The app does not automatically upgrade the Cloudflare account or use paid provider fallback. Some models require a paid billing method, so check the current model catalog and keep the selected model eligible for the Free plan.

If Cloudflare credentials are missing, invalid, temporarily unavailable, or out of quota, Kyrqen falls back to local deterministic extraction. The fallback requires an embedded readable PDF text layer; scanned image-only PDFs need OCR/manual review and are not guessed. Verify all extracted fields against the original document.

## Extraction flow

`POST /api/extract` accepts `multipart/form-data` with:

- `file`: a PDF file, maximum 4 MiB.
- `organizationId`: the target organization UUID.
- Header `x-kyrqen-request: 1` (sent by the included same-origin UI).

The route verifies the Supabase user, checks organization membership and role, validates the PDF signature, writes it to the private bucket, creates a document record and SHA-256 fingerprint, then extracts freight fields. If Cloudflare Workers AI is configured, Kyrqen converts the PDF to Markdown and requests structured fields. Otherwise—or when the provider is unavailable or its free quota is exhausted—it extracts embedded text locally with `unpdf` and applies deterministic label-based rules. Zod validates the result before any shipment is created or linked.

A missing/uncertain value is not invented. If a required field is absent, the document is marked `needs_review`; a shipment is only created automatically when a tracking number is extracted. Existing shipments with the same tracking number within the same organization are linked rather than overwritten.

## Verification commands

```bash
npm run lint
npm run typecheck
npm run build
```

Before accepting real customer records, also test at least two separate test organizations and two users. Confirm that a member of organization A cannot read organization B's rows or Storage objects, and test viewer/finance/ops permissions with real authenticated JWT sessions. Run Supabase Security and Performance Advisors after applying the migration.

## Operational limits and known follow-up work

This first version deliberately caps a PDF at 4 MiB. The extraction route runs synchronously and has a 60-second function ceiling. For customer-scale ingestion, use direct signed uploads or resumable uploads into private Storage, then queue extraction with idempotent jobs, retry/dead-letter handling and durable rate limiting. Vercel's request-body limit makes increasing this route's file size alone unsafe.

The current upload throttle is best-effort and database-count based; it is not a distributed rate limiter. The first extraction workflow does not perform malware scanning, PDF page-count limits, duplicate-document suppression, cross-document reconciliation, field confidence scoring or human approval workflows. Do not process sensitive customer documents until contractual permissions, data-processing terms, retention expectations and incident procedures are understood.

`store: false` requests that the Responses API response not be stored for later retrieval. It does not by itself establish zero data retention or eliminate abuse-monitoring retention. Confirm the provider's applicable data controls before promising a retention policy to customers.

RLS and private Storage policies are controls, not a SOC 2 certification. Certification requires a scoped security program, evidence, operating controls and an independent audit.

## Product truth

No customer count, shipment volume, extraction accuracy, processing-time benchmark, savings metric, carrier connection, ERP integration, payment feature or security certification is claimed by this repository. Those claims require measured evidence and completed integrations.
