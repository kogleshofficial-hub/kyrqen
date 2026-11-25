# Kyrqen Counterparty Intake and Inbound Email

## Scope and data lifecycle

Step 4 adds two ways to receive source documents for an existing shipment:

1. A one-time bearer link at \`/portal/contribute/<token>\`.
2. A tenant-specific inbound mailbox processed by the Postmark or Resend adapter at \`/api/webhooks/inbound-email\`.

Both channels create source-document records in \`public.documents\` with:

- \`document_type = 'unknown'\` until a human classifies it.
- \`processing_status = 'uploaded'\`.
- \`extraction_review_status = 'pending'\`.
- \`uploaded_by = NULL\` for an external contributor.
- \`extracted_data = NULL\` and empty source-field evidence.

No external submission is automatically approved, exported, customs-filed, described as carrier-confirmed, or described as customs-cleared. It is an unreviewed source document until a workspace user processes and reviews it.

## Database and storage model

Migration:

\`supabase/migrations/20261125150000_counterparty_intake_portal.sql\`

Security correction:

\`supabase/migrations/20261125151000_intake_server_finalization_security.sql\`

The migration adds:

- \`counterparty_intake_tokens\`: organization- and shipment-scoped token metadata. Only a SHA-256 digest is stored; the raw 256-bit random token is returned once when a workspace member creates the link.
- \`counterparty_intake_uploads\`: upload reservations and completion metadata.
- \`inbound_email_attachments\`: provider-attachment idempotency and document provenance.
- \`matched_shipment_id\` and \`match_status\` on \`inbound_email_events\`.

All three new tables have RLS enabled. Workspace readers must be members of the same organization. Token-hash values are not exposed through the table's authenticated SELECT grant.

The existing private \`shipment-documents\` bucket is reused. The portal does not make that bucket public and does not use a service-role key in the browser. A guest can upload only to the exact, random path reserved for the valid token and active upload reservation. Each upload is non-upsert and the reservation expires within 30 minutes or at link expiry, whichever comes first.

The browser can request an upload reservation and upload to its own reserved path. It cannot finalize the document. The finalization RPC is executable only by \`service_role\`; the Next.js server route reads the stored object, checks the PDF signature and actual size, computes SHA-256, and only then registers the pending document. This avoids trusting a caller-supplied hash or MIME label.

## Create a counterparty link

1. Open the shipment in Kyrqen.
2. Navigate to its **Evidence Review** workbench.
3. In **Counterparty Intake**, set a descriptive label, an optional expected contributor email, the link expiry and the maximum number of PDFs.
4. Create the link.
5. Copy the full URL immediately and send it to the contributor using your normal communication process.

The raw bearer URL is shown once. Kyrqen stores only its digest, so an existing raw link cannot be reconstructed from the token list. Create a replacement link if the original URL is lost.

Link lifetime is limited to 1–720 hours. The number of files is limited to 1–20. Each PDF is limited to 4 MiB and the total byte quota is limited to 80 MiB. The database serializes reservations per token so concurrent contributors cannot exceed its file or byte allowance.

An expected recipient email, when specified, must be entered exactly in the contribution form. This is a self-reported matching field, not proof of identity or mailbox ownership. The bearer link remains the access credential; distribute it only to the intended counterparty.

## Contributor experience

The public page reveals only the organization label, shipment reference, link expiry and remaining upload quota. It does not reveal the shipment's other fields, members, documents, audit records, or any other shipment.

The upload form accepts PDF files only, up to 4 MiB each. The browser:

1. Requests a reservation using the bearer token.
2. Uploads the file to its reserved private-storage object path.
3. Calls the server-side completion route.
4. Shows the result only after the server has downloaded the stored object and verified its PDF signature and SHA-256.

A contribution failure does not mark the shipment approved. After successful completion, the source document appears in the shipment review queue as pending human review.

The workspace can revoke a link at any time. Revocation blocks new reservations and completion of outstanding reservations. A reservation also expires after 30 minutes.

## Inbound email: organization routing

Each organization has an \`inbound_email_alias\`. Configure your inbound email service so a mailbox local-part is that exact alias. For plus-addressed Postmark addresses, Kyrqen also checks the explicit Postmark \`MailboxHash\` candidates.

An incoming message is routed only to organizations whose stored alias exactly matches one of the recipient-derived candidates. An unknown alias is acknowledged but is not attached to any organization.

For shipment grouping, Kyrqen parses only an explicitly labelled reference from the subject, such as:

- \`Shipment Reference: KYR-001\`
- \`Shipment Ref: KYR-001\`
- \`Reference: KYR-001\`
- \`Shipment ID: KYR-001\`

The extracted string is searched as an exact value within that organization for shipment reference, carrier tracking number, Bill of Lading, House Bill of Lading, booking reference or Air Waybill. One unique record is linked. No record means \`unmatched\`; multiple records mean \`ambiguous\`. Both outcomes leave the email attachments unlinked for a human to assign. The pipeline never creates a shipment from an email.

Email attachment processing is idempotent by provider message ID plus organization and provider attachment ID. A provider retry does not create a second document for an attachment already stored. Each event records its sender, subject, provider, receipt timestamp, attachment count and match status. Each registered document records the source message and attachment name.

Only PDF attachments up to 4 MiB are accepted. Other attachment types are skipped and counted as rejected; they are never converted into PDFs.

## Configure Postmark inbound

Required Vercel environment variables:

- \`POSTMARK_INBOUND_USERNAME\`
- \`POSTMARK_INBOUND_PASSWORD\`
- \`SUPABASE_SERVICE_ROLE_KEY\`

In Postmark:

1. Configure an inbound message stream and forwarding address for your chosen inbound domain.
2. Set its inbound webhook URL to \`https://<your-kyrqen-domain>/api/webhooks/inbound-email\`.
3. Include HTTPS Basic Authentication credentials matching \`POSTMARK_INBOUND_USERNAME\` and \`POSTMARK_INBOUND_PASSWORD\`.
4. Send the provider's test webhook and verify a successful HTTP response.
5. Send a real email to an organization's exact inbound alias and confirm the event appears in the Kyrqen workspace.

Postmark does not currently sign inbound webhook requests with an HMAC signature. Kyrqen validates the HTTPS Basic Authentication header and payload structure. Use Postmark's current published webhook IP ranges in your edge firewall policy where your plan and network configuration support it. Keep the endpoint HTTPS-only.

Postmark embeds attachment bytes as base64 inside its JSON webhook. This Next.js route intentionally caps the inbound request body at approximately 4.2 MiB to stay under Vercel's default 4.5 MiB function request-body limit. The route also limits an individual Postmark PDF to 3 MiB to leave room for base64 expansion and event metadata. Use the Resend adapter for PDFs up to the 4 MiB Kyrqen storage limit.

## Configure Resend inbound

Required Vercel environment variables:

- \`RESEND_WEBHOOK_SECRET\`
- \`RESEND_API_KEY\`
- \`SUPABASE_SERVICE_ROLE_KEY\`

In Resend:

1. Configure an inbound domain or use a Resend-managed inbound address.
2. Add a webhook endpoint at \`https://<your-kyrqen-domain>/api/webhooks/inbound-email\`.
3. Subscribe to the \`email.received\` event.
4. Copy the webhook signing secret into \`RESEND_WEBHOOK_SECRET\`.
5. Create a server-side API key with permission to list received email attachments and download their signed URLs; store it in \`RESEND_API_KEY\`.
6. Send a test inbound email and verify the event in the Kyrqen workspace.

Kyrqen verifies the raw webhook body using the \`svix-id\`, \`svix-timestamp\` and \`svix-signature\` headers before parsing JSON. It rejects timestamps outside a five-minute tolerance. It then calls Resend's received-email attachment API and downloads only HTTPS URLs returned by that API.

## Environment variable security

The complete environment variable list is in \`.env.example\`.

\`SUPABASE_SERVICE_ROLE_KEY\`, \`POSTMARK_INBOUND_PASSWORD\`, \`RESEND_API_KEY\` and \`RESEND_WEBHOOK_SECRET\` are server-only secrets. Do not prefix them with \`NEXT_PUBLIC_\`, place them in Client Components, or return them from an API route.

After setting variables in Vercel, redeploy the application for the values to become available to the server functions. Do not commit actual credentials to GitHub or add them to this document.

## Operational monitoring

Workspace administrators and operators can review partner contributions in the shipment's **Evidence Review → Counterparty Intake** panel. Inbound email events and attachment rows are protected by organization-level RLS. The application should surface processing failures through the platform's runtime logs and the existing \`inbound_email_events.processing_error\` field.

A provider delivery that receives a 5xx response may be retried by the provider. Idempotency keys prevent already-stored attachments from being duplicated. A partial event can be retried; attachments already registered are skipped, and unprocessed attachments can be attempted again.

## Verification checklist

### Counterparty portal

- Create a link from an authorized owner, admin or operator account.
- Confirm the raw token is shown once and no raw token exists in the token table.
- Open the public link in a signed-out browser session.
- Confirm an invalid, expired or revoked link does not reveal shipment information.
- Reserve and upload a small valid PDF.
- Confirm the server verifies the actual stored bytes and records a SHA-256.
- Confirm the document is linked only to the link's shipment and remains pending human review.
- Attempt a non-PDF file, a file larger than 4 MiB and a file beyond the token quota; all must be rejected.
- Confirm an anonymous role cannot call the finalization RPC.
- Revoke the link and confirm another upload reservation fails.

### Inbound email

- Configure a provider with the exact organization alias.
- Send an email containing a PDF with a subject \`Shipment Reference: <exact-reference>\`.
- Confirm a unique match is linked to that shipment.
- Send a message with no reference, then with a non-unique reference; both must remain unmatched/ambiguous.
- Send the same provider event twice and confirm it does not create duplicate documents.
- Send a non-PDF attachment and confirm it is rejected without creating a document.
- Confirm the new documents have no extractor-approved status and no approval timestamp.
- Confirm an unknown recipient alias cannot route an email into another organization.

### Production

- Run \`npm test\`.
- Run \`npm run lint\`.
- Run \`npm run typecheck\`.
- Run \`npm run build\`.
- Inspect Supabase security and performance advisors after the migration.
- Verify GitHub Actions and Vercel report success for the merged main commit.
