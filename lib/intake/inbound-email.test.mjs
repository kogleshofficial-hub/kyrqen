import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  classifyShipmentMatch,
  extractInboxAliasCandidates,
  extractTenantSlugCandidates,
  extractPostmarkRecipientEmails,
  extractResendRecipientEmails,
  parseExplicitShipmentReference,
  parseExplicitShipmentReferences,
  PostmarkInboundSchema,
  ResendInboundSchema,
  safeInboundFileName,
  validateInboundPdf,
  verifyPostmarkBasicAuth,
  verifyResendWebhookSignature
} from "./inbound-email.ts";

test("Postmark inbound payload schema accepts the documented attachment form", () => {
  const parsed = PostmarkInboundSchema.parse({
    MessageID: "883953f4-6105-42a2-a16a-77a8eac79483",
    OriginalRecipient: "aero-123@inbound.example.com",
    FromFull: { Email: "shipper@example.com", Name: "Partner" },
    ToFull: [{ Email: "aero-123@inbound.example.com", MailboxHash: "" }],
    Subject: "Shipment Reference: KYR-001",
    Attachments: [{
      Name: "bill-of-lading.pdf",
      ContentType: "application/pdf",
      Content: Buffer.from("%PDF-1.7").toString("base64"),
      ContentLength: 8
    }]
  });
  assert.equal(parsed.Attachments?.length, 1);
  assert.equal(parsed.Attachments?.[0]?.ContentType, "application/pdf");
});

test("extracts explicit shipment, master B/L, house B/L and booking references from email subject and body", () => {
  assert.deepEqual(
    parseExplicitShipmentReferences(
      "Re: booking reference: BK-2401",
      "Please attach to Master B/L: MBL-4491 and House B/L No: HBL-8812.\nShipment Reference: KYR-44."
    ),
    ["BK-2401", "KYR-44", "MBL-4491", "HBL-8812"]
  );
});

test("does not treat unlabelled numbers or message ids as shipment references", () => {
  assert.deepEqual(
    parseExplicitShipmentReferences("Re: Updated documents", "Message-ID: <12345@example.com>. Container: MSKU1234565"),
    []
  );
});

test("Postmark inbound payload retains message body and thread headers", () => {
  const parsed = PostmarkInboundSchema.parse({
    MessageID: "postmark-id",
    TextBody: "Booking Reference: BK-2401",
    Headers: [
      { Name: "Message-ID", Value: "<mail-2@example.com>" },
      { Name: "In-Reply-To", Value: "<mail-1@example.com>" },
      { Name: "References", Value: "<mail-0@example.com> <mail-1@example.com>" }
    ]
  });
  assert.equal(parsed.TextBody, "Booking Reference: BK-2401");
  assert.equal(parsed.Headers?.[1]?.Name, "In-Reply-To");
});

test("Resend inbound event schema extracts recipient and attachment identifiers", () => {
  const parsed = ResendInboundSchema.parse({
    type: "email.received",
    data: {
      email_id: "56761188-7520-42d8-8898-ff6fc54ce618",
      message_id: "<partner-message-1>",
      to: ["aero-123@inbound.example.com"],
      attachments: [{
        id: "2a0c9ce0-3112-4728-976e-47ddcd16a318",
        filename: "invoice.pdf",
        content_type: "application/pdf"
      }]
    }
  });
  assert.equal(parsed.data.attachments?.[0]?.id, "2a0c9ce0-3112-4728-976e-47ddcd16a318");
});

test("Postmark Basic Auth accepts only the configured credentials", () => {
  const header = "Basic " + Buffer.from("kyrqen:secret-password").toString("base64");
  assert.equal(verifyPostmarkBasicAuth(header, "kyrqen", "secret-password"), true);
  assert.equal(verifyPostmarkBasicAuth(header, "kyrqen", "wrong"), false);
  assert.equal(verifyPostmarkBasicAuth(null, "kyrqen", "secret-password"), false);
});

test("Resend Svix verification validates raw body, timestamp, and signature", () => {
  const rawBody = '{"type":"email.received","data":{"email_id":"x"}}';
  const secretBytes = Buffer.alloc(32, 7);
  const secret = "whsec_" + secretBytes.toString("base64");
  const id = "msg_12345";
  const timestamp = "1795600000";
  const signature = createHmac("sha256", secretBytes)
    .update(id + "." + timestamp + "." + rawBody)
    .digest("base64");

  assert.equal(verifyResendWebhookSignature({
    rawBody, svixId: id, svixTimestamp: timestamp,
    svixSignature: "v1," + signature, webhookSecret: secret, nowSeconds: 1795600000
  }), true);
  assert.equal(verifyResendWebhookSignature({
    rawBody: rawBody + " ", svixId: id, svixTimestamp: timestamp,
    svixSignature: "v1," + signature, webhookSecret: secret, nowSeconds: 1795600000
  }), false);
  assert.equal(verifyResendWebhookSignature({
    rawBody, svixId: id, svixTimestamp: timestamp,
    svixSignature: "v1," + signature, webhookSecret: secret, nowSeconds: 1795600400
  }), false);
});

test("inbound aliases support direct and plus-addressed recipients", () => {
  assert.deepEqual(extractInboxAliasCandidates("AERO-328426@example.com"), ["aero-328426"]);
  assert.deepEqual(
    extractInboxAliasCandidates("inbound+nilai-logistics-4698c3@example.com"),
    ["inbound", "nilai-logistics-4698c3"]
  );
  assert.deepEqual(extractInboxAliasCandidates("not-an-email"), []);
});

test("tenant inbox addresses route only the exact packets subdomain", () => {
  assert.deepEqual(extractTenantSlugCandidates("packets@nilai-logistics.kyrqen.io", "kyrqen.io"), ["nilai-logistics"]);
  assert.deepEqual(extractTenantSlugCandidates("packets+tag@nilai-logistics.kyrqen.io", "kyrqen.io"), []);
  assert.deepEqual(extractTenantSlugCandidates("other@nilai-logistics.kyrqen.io", "kyrqen.io"), []);
  assert.deepEqual(extractTenantSlugCandidates("packets@attacker-kyrqen.io", "kyrqen.io"), []);
  assert.deepEqual(extractTenantSlugCandidates("packets@nilai-logistics.kyrqen.io", ""), []);
});

test("Postmark recipient extraction prefers OriginalRecipient and deduplicates addresses", () => {
  const parsed = PostmarkInboundSchema.parse({
    MessageID: "m-1",
    OriginalRecipient: "aero-1@example.com",
    ToFull: [
      { Email: "aero-1@example.com" },
      { Email: "other@example.com" }
    ]
  });
  assert.deepEqual(extractPostmarkRecipientEmails(parsed), ["aero-1@example.com", "other@example.com"]);
});

test("Resend recipient extraction normalizes and deduplicates", () => {
  const parsed = ResendInboundSchema.parse({
    type: "email.received",
    data: {
      email_id: "56761188-6105-42d8-8898-ff6fc54ce618",
      to: ["AERO-1@example.com", "aero-1@example.com"]
    }
  });
  assert.deepEqual(extractResendRecipientEmails(parsed), ["aero-1@example.com"]);
});

test("shipment matching requires an explicit reference label", () => {
  assert.equal(parseExplicitShipmentReference("RE: Shipment Ref: KYR-2026/001"), "KYR-2026/001");
  assert.equal(parseExplicitShipmentReference("Reference #AB-001"), "AB-001");
  assert.equal(parseExplicitShipmentReference("Ship these to Kuala Lumpur please"), null);
  assert.equal(parseExplicitShipmentReference("Shipment ID: 12345"), "12345");
});

test("match classification never turns an absent or ambiguous match into a shipment", () => {
  assert.equal(classifyShipmentMatch(0), "unmatched");
  assert.equal(classifyShipmentMatch(1), "matched");
  assert.equal(classifyShipmentMatch(2), "ambiguous");
  assert.throws(() => classifyShipmentMatch(-1), RangeError);
});

test("unsafe paths and non-PDF filenames are rejected", () => {
  assert.equal(safeInboundFileName("../../bill of lading.pdf"), "bill of lading.pdf");
  assert.equal(safeInboundFileName("image.png"), null);
  assert.equal(safeInboundFileName(""), null);
});

test("PDF validation checks extension, MIME, size and magic bytes", () => {
  const pdf = Buffer.from("%PDF-1.7\nvalid-test");
  assert.deepEqual(validateInboundPdf("bill.pdf", "application/pdf", pdf), {
    valid: true,
    fileName: "bill.pdf"
  });
  assert.equal(validateInboundPdf("bill.pdf", "image/png", pdf).valid, false);
  assert.equal(validateInboundPdf("bill.pdf", "application/pdf", Buffer.from("not a PDF")).valid, false);
  assert.equal(validateInboundPdf("bill.pdf", "application/pdf", Buffer.alloc(5000), 100).valid, false);
});
