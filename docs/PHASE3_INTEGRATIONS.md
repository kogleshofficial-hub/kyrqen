# Phase 3 connectivity and operations

## Inbound freight email

The inbound webhook is available at:

- `POST /api/webhooks/inbound-email`

Supported provider adapters are Postmark inbound webhooks and Resend `email.received` webhooks. Postmark uses the configured Basic Auth credentials; Resend uses Svix signature validation and the Resend API to fetch attachment bytes.

For tenant address routing, set `KYRQEN_INBOUND_DOMAIN` to the verified receiving domain, for example `kyrqen.io`. The processor then matches exact recipients in the form:

`packets@[organization-slug].kyrqen.io`

Domain ownership, receiving-domain setup and MX records must be configured with the email provider before mail can reach Kyrqen. This repository does not create domain ownership or DNS records.

Postmark's inline payload limit is kept deliberately small (3 MiB per attachment) to fit the serverless request envelope. Use Resend or a provider that supplies attachment download URLs for larger PDFs and ZIP files. ZIP expansion is bounded, checks CRCs, rejects encrypted and ZIP64 archives, blocks traversal/symlink entries, accepts PDF entries only, and caps archive/expanded sizes.

The server extracts native PDF text deterministically and stores page/source-line/bounding-box evidence. Scanned pages are marked for the existing browser-local OCR and visual inspection workflow; server-side OCR is not claimed or silently substituted. Email ingestion only persists candidate values to pending documents. It never changes live shipment fields or approves a document.

Matched source PDFs are checked against the existing shipment snapshot when source-line evidence exists. Findings appear in the pending document's review/error context and an inbound notification. When a shipment has an assigned operator, the notification is visible only to that member. Unmatched packets generate workspace-visible notifications.

## Shipment operator assignment

Authorized workspace roles (owner, admin, organization admin, operations and senior operator) can assign a shipment to an existing member from the shipment evidence-review screen. The assignment is tenant-bound by database foreign keys and changes are audited.

Notifications with a recipient are visible only to that recipient. Notifications without a recipient are workspace-visible and are used for unmatched or ambiguous inbound packets.

## Verified packet exports

`GET /api/workspace/shipments/[id]/export?format=json|csv|xml|edifact`

Exports are refused unless the shipment has at least one linked document and every linked document is both processed and approved. Source document hashes and review metadata are included in the structured packet.

The XML is Kyrqen's canonical packet schema. The EDIFACT output is a generic IFTMIN D.96A candidate interchange, not a certified implementation of every partner's MIG. CargoWise, Magaya, SAP, Oracle and national customs integrations need the recipient's current API/schema, partner identifiers, authentication and test implementation guide. Do not send candidate EDIFACT/XML to production filing without that mapping and acceptance testing.

## Outbound webhooks

The workspace Integrations page creates webhook endpoints for `shipment.approved`. Each endpoint receives a random signing secret; the secret is encrypted with AES-256-GCM at rest and shown only once when created.

Delivery worker:

`POST /api/cron/webhook-outbox` (called immediately after an approved shipment) and `GET /api/cron/webhook-outbox` (scheduled fallback).

On each successful shipment approval, Kyrqen immediately calls this worker once after the approval transaction commits. A Supabase Cron job calls the worker every 15 minutes using a timestamped HMAC request signed from a secret held in Supabase Vault. Vercel Cron also runs a once-daily fallback sweep at 00:00 UTC on the Hobby plan. These overlapping invocations are safe because the outbox claim operation is transactional and idempotent.

Configure these server-only environment variables in Vercel:

- `CRON_SECRET`: a unique random secret shared with the named Supabase Vault secret `kyrqen_webhook_outbox_cron_secret`. The database sends a short-lived HMAC signature, not this reusable secret, in the pg_net request.
- `KYRQEN_WEBHOOK_ENCRYPTION_KEY_HEX`: a cryptographically random 32-byte (64 hex character) key. Keep it stable; rotating it requires a planned re-encryption of stored webhook secrets.

Each delivery uses `X-Kyrqen-Event`, `X-Kyrqen-Delivery`, `X-Kyrqen-Timestamp`, `X-Kyrqen-Signature` and `Idempotency-Key` headers. Signature input is `timestamp + "." + exact raw request body`, HMAC-SHA256 with the endpoint secret. The worker uses HTTPS, rejects non-public DNS answers, pins the request to the resolved public address, does not follow redirects and limits response size/time.

Receivers should verify the HMAC against the exact raw body, enforce timestamp freshness, store delivery IDs idempotently, and return a 2xx only after accepting the event. Retries and terminal failure handling are controlled by the existing Supabase outbox functions.

## External shipper contribution portal

The existing portal is available from a shipment review screen. It uses expiring/revocable bearer links, file/byte quotas, private storage and a completion flow that registers uploads as pending documents. External contributors do not receive workspace membership. Operators must still inspect and approve contributed documents.

## Provider/domain setup status

The production project currently lacks a verified `kyrqen.io` receiving domain and configured inbound provider credentials. Therefore the application now supports slug-based routing, but addresses cannot receive email until the domain/MX and Postmark or Resend secrets are supplied in Vercel. Do not advertise those addresses as active before a provider sends a successful test message and Kyrqen creates a pending source draft.
