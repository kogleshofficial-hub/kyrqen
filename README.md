# Kyrqen

**Freight paperwork, made operational.**

Kyrqen is an early-stage document-first workspace for freight operations. The current foundation stores shipping PDFs privately and extracts a limited set of clearly labelled fields for an operator to review.

This is not autonomous customs processing or an enterprise-ready freight platform. It is a controlled prototype with explicit limits.

## Current capabilities

- Next.js App Router, TypeScript and Tailwind CSS.
- Supabase email/password authentication using cookie-based SSR sessions.
- Organization workspaces and role-based membership.
- PostgreSQL row-level security and private Supabase Storage.
- Authenticated PDF upload with a 4 MiB limit and PDF signature checks.
- SHA-256 duplicate detection within a workspace.
- Local PDF text extraction using Mozilla PDF.js; the extraction path does not call a paid AI API and requires no OpenAI API key.
- Freight-specific labelled-field and ISO 6346 container check-digit screening.
- Page-level text evidence and warnings saved with each extraction.
- All automatically extracted documents remain in `needs_review`; this route never creates or changes a shipment record.
- Authenticated PDF downloads through short-lived signed URLs.

## Technology

- Node.js 22+
- Next.js 16.4.6 / React 19.3.1
- TypeScript 5.9
- Tailwind CSS 4
- Supabase PostgreSQL, Auth and private Storage
- PDF.js (`pdfjs-dist` 6.5.438)
- Zod 4

## Local setup

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env.local`.
3. Set the Supabase URL and publishable key for the Kyrqen Supabase project.
4. Install dependencies and run the app.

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
| `NEXT_PUBLIC_APP_URL` | Exact public origin for authentication redirects | Browser-safe |

No OpenAI, Gemini or other hosted model API key is required for the current PDF intake route. Supabase remains necessary for authentication and private storage. Never put a Supabase secret/service-role key in a `NEXT_PUBLIC_` variable or commit `.env.local`.

## Supabase setup

The `.env.example` contains the Supabase project URL assigned to Kyrqen. Confirm that the dashboard project reference is `mtbbpzxcznywlwfnznhf` before applying any migration.

The core schema migration is:

`supabase/migrations/20261114000100_kyrqen_core.sql`

Apply it only to the intended Kyrqen Supabase project. The migration creates the application tables, row-level security policies and private Storage bucket.

In Supabase Auth settings, configure the Site URL and redirect URLs for local development and the actual production domain. The production origin must match the Vercel deployment domain.

## PDF intake flow

`POST /api/extract` accepts multipart form data containing:

- `file`: a PDF, maximum 4 MiB.
- `organizationId`: the destination workspace UUID.
- Header `x-kyrqen-request: 1`, sent by the included same-origin dashboard UI.

The route verifies the Supabase session, checks workspace membership and role, validates the PDF signature, stores the original file in private Storage, records its SHA-256 fingerprint, extracts embedded text with PDF.js and records the result with evidence and warnings.

### Current extraction limits

- Maximum 30 pages and 180,000 extracted text characters.
- Reads embedded text only. Scanned/image-only PDFs are stored and marked for human review; OCR is not included.
- Field matching is deterministic and template-dependent. It can miss valid fields or capture the wrong adjacent text.
- A container-number candidate is screened with the ISO 6346 check digit, but this is not proof that the container belongs to the shipment.
- The system does not currently perform field approval, OCR, carrier lookups, customs filing, shipment creation from the extraction, or automatic operational decisions.
- Every extraction stays pending human review. Verify the original PDF before using any extracted value.

## Verification

Run:

```bash
npm ci --no-audit --no-fund
npm run lint
npm run typecheck
npm run build
```

Before any real customer pilot, test separate workspaces and users, verify that cross-workspace reads and downloads are blocked, test all role permissions, and run the Supabase Security and Performance Advisors.

## Operational and privacy limits

The upload throttle is a best-effort database count, not a distributed rate limiter. The synchronous upload path is designed for small prototypes, not high-volume ingestion. It does not currently include malware scanning, OCR, queue/retry infrastructure, confidence calibration, a complete human approval workflow or formal incident handling.

Do not upload customer or confidential freight documents during development. A pilot involving company information requires the company's written permission, appropriate data-handling terms, and an adult/guardian to participate in any formal agreements.

RLS and private Storage are important controls; they do not constitute SOC 2 certification or a guarantee of security.

## Product truth

No customer count, extraction accuracy, time savings, shipment volume, carrier integration, ERP integration, certification or revenue is claimed. Those claims require measured evidence and completed integrations.
