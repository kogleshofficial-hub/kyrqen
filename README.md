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
- Authenticated PDF upload, SHA-256 file fingerprinting, OpenAI Responses API extraction and Zod structured-output validation.
- Human-review state when required shipment fields are missing.
- Shipment dashboard with exact total counts, recent records and a document register.
- Authenticated PDF downloads through short-lived signed URLs; private Storage objects are never made public.

## Stack

- Node.js 24+
- Next.js 16.4.6 / React 19.3.1
- TypeScript 5.9
- Tailwind CSS 4
- Supabase PostgreSQL, Auth and private Storage
- OpenAI Node SDK 7.17.0
- Zod 4

## Local setup

1. Install Node.js 24 or newer.
2. Copy `.env.example` to `.env.local`.
3. Fill in the Supabase publishable key. For local AERO, install Ollama and pull the configured open-weight model. The OpenAI key is only used by the existing hosted PDF extraction feature, not AERO.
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
| `OPENAI_API_KEY` | Calls OpenAI Responses API | Server only |
| `OPENAI_MODEL` | Vision-capable extraction model; default `gpt-4.1` | Server only |
| `AERO_MODEL` | General assistant model; default `gpt-6.1-sol`; `gpt-6-astra` is the premium flagship option | Server only |
| `AERO_REASONING_EFFORT` | Reasoning effort: `low`, `medium`, `high`, `xhigh` or `max`; default `max` | Server only |
| `AERO_API_KEY` | Optional separate provider key for AERO; otherwise it reuses `OPENAI_API_KEY` | Server only |
| `NEXT_PUBLIC_APP_URL` | Exact app origin for auth callback and origin checks | Browser-safe |

Never add a Supabase secret/service-role key or OpenAI API key to a `NEXT_PUBLIC_` variable. Never commit `.env.local`.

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

The route verifies the Supabase user, checks organization membership and role, validates the PDF signature, writes it to the private bucket, creates a document record, calls the OpenAI Responses API with `store: false`, validates the returned structure, creates or links a shipment, then records an audit event.

A missing/uncertain value is not invented. If a required field is absent, the document is marked `needs_review`; a shipment is only created automatically when a tracking number is extracted. Existing shipments with the same tracking number within the same organization are linked rather than overwritten.

## AERO AI assistant

AERO is a separate, authenticated assistant module inside the Kyrqen workspace. It runs an open-weight language model through a self-hosted Ollama runtime. The default model is `qwen3:8b`, served locally at `http://127.0.0.1:11434` during development. AERO does not call OpenAI, Anthropic, Google or another hosted inference API. The model weights and inference runtime execute on infrastructure controlled by Kyrqen.

Implemented in this release:

- Workspace membership is verified on every chat request.
- Conversation ownership is per authenticated user, even inside a shared organization.
- Conversations and messages are stored in dedicated tables with RLS and explicit Data API grants; users can delete their own conversations and cascade-delete the associated messages.
- Assistant output is streamed to the browser and persisted only after a complete response.
- User messages, saved history and model output are bounded; a best-effort per-user message throttle is applied.
- The AI has no tools or direct ability to change shipments, documents, members, payments or external systems.
- The system prompt reflects Kyrqen's verified capabilities and instructs the assistant not to invent shipment facts, claim live data access or present uncertain trade determinations as authoritative.
- A user can explicitly opt in per message to a bounded, read-only snapshot of up to 30 recent shipments, 30 document-status records and 50 tracking events. This uses the authenticated Supabase client and existing row-level security.
- Each workspace snapshot access is recorded in `audit_logs` before the data is sent to the model provider. If audit logging fails, the snapshot is not sent.
- The snapshot excludes PDF bytes, original filenames, storage paths, contact emails/phone numbers, public tracking secrets and raw extracted document payloads.

Apply the additive migration `supabase/migrations/20261116000100_aero_ai.sql` to the same Supabase project used by Kyrqen before using AERO. The migration creates only the AERO conversation and message tables; it does not alter the existing freight workflow. The follow-up migration `20261116000200_aero_conversation_owner_index.sql` adds the supporting owner index.

AERO sends conversation history to the self-hosted Ollama runtime configured by Kyrqen. When a user checks the per-message workspace-data option, it also sends the bounded snapshot described above. In the local setup, inference happens on the machine running Ollama and does not require per-token API billing to an AI provider. For remote use, the runtime must be hosted on infrastructure controlled by Kyrqen and protected by network access controls, HTTPS and authentication. AERO reads selected shipment and operational metadata only when the user opts in; it does not read PDF bytes or full document contents.

Self-hosting removes per-token AI-provider charges, but it is not cost-free at production scale: Kyrqen must supply the compute, electricity, storage, network and operations. The Qwen3 open-weight family is published under Apache 2.0; review the exact model artifact and its license before redistribution or commercial deployment. AERO is not a model trained from scratch by Kyrqen yet; this release runs an existing open-weight model with Kyrqen-specific instructions and authorized business context. Do not treat a successful deployment as evidence of model quality, trade compliance or customer readiness.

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
