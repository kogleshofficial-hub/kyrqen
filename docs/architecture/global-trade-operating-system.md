# Kyrqen Global Trade Operating System

## Architecture baseline

This document defines the repository architecture and database boundaries for the seven-step Global Trade Operating System build. Step 1 creates the database foundation and this architecture record. Application modules are added in their numbered steps, not stubbed into the codebase ahead of their implementation.

Kyrqen remains a Next.js App Router application backed by Supabase PostgreSQL, Supabase Auth and private Supabase Storage. Server actions and route handlers use authenticated Supabase clients for workspace operations. Capability-token endpoints are server-side and expose only their explicitly scoped data.

## Complete target file tree

The tree below distinguishes files that already exist from files introduced in later roadmap steps.

```text
kyrqen/
├── app/
│   ├── actions.ts
│   ├── layout.tsx
│   ├── page.tsx
│   ├── globals.css
│   ├── login/
│   │   └── page.tsx
│   ├── signup/
│   │   └── page.tsx
│   ├── auth/
│   │   └── callback/
│   │       └── route.ts
│   ├── dashboard/
│   │   ├── page.tsx
│   │   └── dashboard-client.tsx
│   ├── track/
│   │   └── [public_token]/
│   │       └── page.tsx
│   ├── workspace/                         (Step 3)
│   │   ├── layout.tsx
│   │   └── shipments/
│   │       └── [id]/
│   │           └── review/
│   │               └── page.tsx
│   ├── portal/                            (Step 4)
│   │   └── contribute/
│   │       └── [token]/
│   │           └── page.tsx
│   └── api/
│       ├── audit-charges/
│       │   └── route.ts
│       ├── classify-goods/
│       │   └── route.ts
│       ├── command-search/
│       │   └── route.ts
│       ├── extract/
│       │   └── route.ts
│       ├── documents/
│       │   └── [documentId]/
│       │       ├── download/
│       │       │   └── route.ts
│       │       └── review/
│       │           └── route.ts
│       ├── shipments/
│       │   ├── [shipmentId]/
│       │   │   └── tracking-token/
│       │   │       └── route.ts
│       │   └── free-time/
│       │       └── route.ts
│       ├── exports/                       (Step 5)
│       │   ├── shipment-json/
│       │   │   └── route.ts
│       │   ├── manifest-csv/
│       │   │   └── route.ts
│       │   └── customs-summary/
│       │       └── route.ts
│       └── webhooks/                      (Step 4)
│           └── inbound-email/
│               └── route.ts
├── components/
│   ├── ActiveShipmentsBoard.tsx
│   ├── CommandPalette.tsx
│   ├── DocumentReviewStudio.tsx
│   ├── MarketingWorkbench.tsx
│   ├── RevenueProtection.tsx
│   ├── SplitScreenReviewStudio.tsx
│   └── auth-form.tsx
├── src/
│   ├── components/                        (Step 6)
│   │   └── InteractiveWorkbench.tsx
│   └── lib/
│       ├── compliance/                    (Step 2)
│       │   ├── tradeValidator.ts
│       │   ├── tradeSchemas.ts
│       │   └── tradeValidator.test.ts
│       ├── export/                        (Step 5)
│       │   ├── tradeExporter.ts
│       │   ├── exportSchemas.ts
│       │   └── tradeExporter.test.ts
│       ├── security/
│       │   ├── accessProfiles.ts          (Step 3)
│       │   └── scopedShareTokens.ts       (Step 4)
│       └── validation/
│           └── apiSchemas.ts              (Step 3)
├── lib/
│   ├── ai/
│   │   └── cloudflare.ts
│   ├── compliance/
│   │   ├── discrepancyEngine.ts
│   │   ├── discrepancyEngine.test.mjs
│   │   ├── iso6346.ts
│   │   └── iso6346.test.mjs
│   ├── extraction/
│   │   ├── freightText.ts
│   │   ├── freightText.test.mjs
│   │   └── pdfFreightParser.ts
│   ├── supabase/
│   │   ├── client.ts
│   │   ├── config.ts
│   │   └── server.ts
│   ├── validators.ts
│   └── validators.test.mjs
├── supabase/
│   ├── config.toml
│   └── migrations/
│       ├── 20261114000100_kyrqen_core.sql
│       ├── 20261114063526_kyrqen_foreign_key_indexes.sql
│       ├── 20261114083100_kyrqen_inbound_alias_entropy.sql
│       ├── 20261116100000_freight_evidence_and_discrepancies.sql
│       ├── 20261118150000_document_approval_gate.sql
│       ├── 20261124120000_enterprise_command_center.sql
│       └── 20261125100000_global_trade_operating_system_foundation.sql
├── tests/
│   ├── database/                           (Step 1 follow-up verification)
│   ├── integration/                        (Step 7)
│   └── fixtures/                           (Step 2 and Step 6)
├── types/
│   ├── database.types.ts
│   └── logistics.ts
├── docs/
│   └── architecture/
│       └── global-trade-operating-system.md
├── .env.example
├── .github/
│   └── workflows/
│       └── ci.yml
├── .nvmrc
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── package-lock.json
├── postcss.config.mjs
├── proxy.ts
└── tsconfig.json
```

### Existing compatibility boundary

The current application already uses `organizations`, `organization_members`, `shipments`, and `documents`. These remain the canonical production tables. The upgrade does not create a second copy of any of them.

- `shipment_documents` is a read-only, security-invoker view over `documents`. It preserves the requested domain name without duplicating source files or approval state.
- `extracted_fields` stores individual normalized assertions and their source evidence. Existing `documents.extracted_data` and `documents.field_evidence` remain intact during the transition.
- `reconciliation_findings` becomes the normalized source for durable cross-document and compliance findings. Legacy discrepancy rows remain available through their existing table and policies.
- `shipment_audit_events` is a dedicated append-only event stream. Existing `audit_logs` remains available for compatibility.
- `scoped_share_tokens` is the capability-token record for future counterparty contribution and tracking scopes. It stores hashes, never raw bearer tokens.
- Existing public client tracking continues to use its current hashed-token RPC until the portal step introduces the additional scoped contribution flows.

## Tenant and access model

The production membership enum already contains `owner`, `admin`, `ops`, `finance`, and `viewer`. The migration keeps that enum intact and maintains an `access_profile` column from the legacy role using a database trigger:

| Existing membership role | Enterprise access profile | Intended authority |
| --- | --- | --- |
| `owner` | `admin` | Workspace and membership administration |
| `admin` | `admin` | Workspace administration |
| `ops` | `operator` | Operational intake, edits, exception resolution and approval |
| `finance` | `auditor` | Operational read access and financial audit work |
| `viewer` | `external_viewer` | No direct workspace table access; token-scoped portal only |

The new RLS helper is `private.kyrqen_has_trade_access_profile(organization_id, profiles)`. New and upgraded policies use it. Existing server-side approval RPCs retain their established role checks, so this migration does not widen their approval authority.

All new tenant-owned records carry `organization_id`. Foreign keys that connect tenant records use composite keys containing `organization_id`, preventing a row in one workspace from referencing a shipment, document or finding in another workspace.

## Data model and relationships

```text
organizations
  ├── organization_members
  ├── shipments
  │     ├── documents (canonical table, linked after approval)
  │     │     └── extracted_fields
  │     ├── reconciliation_findings
  │     │     └── reconciliation_finding_sources ── documents
  │     ├── shipment_audit_events
  │     └── scoped_share_tokens
  └── documents (unlinked drafts are allowed before approval)

shipment_documents = security-invoker view over documents
```

The document lifecycle is deliberately explicit:

1. Upload creates a private, unlinked document draft with its SHA-256 fingerprint.
2. Extraction writes draft values and evidence. An extracted value is not a verified fact.
3. Validation and reconciliation produce findings. A CRITICAL finding stays unresolved until an authorized user resolves or accepts it.
4. An Admin or Operator invokes the existing transactional review RPC.
5. The database approval trigger locks the shipment row and rejects approval if an unresolved CRITICAL finding exists.
6. The same transaction links the document, changes its approval state, and writes shipment audit events. A failure rolls back the linked shipment and approval together.

The approval guard and finding-write guard lock the same shipment row. A concurrent CRITICAL finding therefore cannot be inserted and committed between the approval transaction's lock and its finding check.

A CRITICAL finding recorded after a document was already approved does not silently rewrite the historical approval decision. It remains a new event that must be surfaced as a subsequent exception.

## RLS policy matrix

| Resource | Admin | Operator | Auditor | External Viewer |
| --- | --- | --- | --- | --- |
| Organizations and membership directory | Read and administer | Read own workspace | Read own workspace | Own membership only |
| Shipments | Read, create, update, delete | Read, create, update | Read | No direct access |
| Source documents | Read, upload, update, delete | Read, upload, update | Read | No direct access |
| Extracted fields | Read and edit | Read and edit | Read | No direct access |
| Reconciliation findings | Read and manage | Read and manage | Read | No direct access |
| Finding source links | Read and create | Read and create | Read | No direct access |
| Shipment audit events | Read only | Read only | Read only | No direct access |
| Scoped share token hashes | Read | Server-mediated issuance only | No access | Token-scoped server response only |

Application roles do not receive direct write access to `shipment_audit_events`. Database triggers write the events. Update, delete and truncate operations are blocked by an immutability trigger.

## Step 1 migration

File: `supabase/migrations/20261125100000_global_trade_operating_system_foundation.sql`

The migration is additive and is ordered after `20261124120000_enterprise_command_center.sql`. It:

- Adds the database-maintained enterprise access profile mapping.
- Normalizes reconciliation severity to `CRITICAL`, `HIGH`, `MEDIUM`, or `LOW`.
- Creates normalized extracted fields and tenant-safe finding source links.
- Creates immutable shipment audit events and scoped hashed share tokens.
- Creates the `shipment_documents` security-invoker view.
- Rebuilds tenant-aware policies for the core operational tables and supporting V5 tables.
- Adds finding serialization, audit event writer triggers, and the critical-finding approval gate.
- Does not replace the existing transactional approval RPC or alter the SHA-256 file fingerprint.

### Migration application

Apply migrations in timestamp order through the Supabase CLI or the project's normal migration pipeline. Do not paste the migration into a production SQL editor as an untracked one-off change. After applying it in the intended environment, regenerate `types/database.types.ts` from that same Supabase project before application code begins using the new tables.

### Step 1 validation performed

The migration was executed against the connected PostgreSQL schema inside an explicit transaction and rolled back. The validation also executed the preceding V5 enterprise command-center migration followed by this foundation migration in sequence, then rolled back the combined transaction. PostgreSQL returned no SQL errors. No live schema changes were committed by this validation.

This validates DDL, function and trigger creation, RLS policy definitions, constraints, foreign keys and migration ordering. A synthetic fixture was also executed inside the rolled-back transaction: an unresolved CRITICAL finding blocked document approval, resolving that finding allowed the same complete draft to be approved, and an attempted audit-event update was rejected by the immutability trigger. The fixture organization, shipment, document, finding and audit events were all rolled back.

These checks do not replace authenticated browser/API end-to-end tests, which are part of the final integration step.
