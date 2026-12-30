# Letter of Credit review

## Purpose

The workspace Letter of Credit checker is a decision-support comparison between a pasted SWIFT MT700 message and source values already extracted from approved shipment documents.

Open it at **Workspace → Financial protection → Letter of Credit checker**.

## Inputs and supported comparisons

The operator selects a shipment and pastes a tagged MT700 message. The API requires an authenticated workspace member with an owner, admin, organisation-admin, operations, senior-operator or finance role. It loads only source documents that are both processed and approved for that same shipment and organisation.

The current rules cover:

- Field 59 beneficiary compared with the commercial invoice supplier or bill-of-lading shipper.
- Field 50 applicant compared with the commercial invoice buyer or bill-of-lading consignee.
- Field 32B amount compared with the approved commercial invoice total, with field 39A tolerance when present.
- Field 32B currency compared with the invoice currency.
- Fields 44E and 44F compared with bill-of-lading loading and discharge ports.
- Field 44C latest shipment date compared with an extracted on-board / shipment date, where the parser has a supported value.
- Recognizable field 46A document types compared with the approved source documents linked to the shipment.
- Recognizable Incoterms in fields 45A / 47A compared with extracted invoice or bill-of-lading terms.

The implementation supports common MT700 field option letters where relevant. An unrecognized format or missing extracted value is shown as **NOT ASSESSED** rather than silently treated as a match.

## Result meanings

- **MATCH** means the available normalized values agree under the rule implemented.
- **CONFLICT** means a supported rule found a concrete difference such as currency, amount outside the stated tolerance, route port or a known shipment date later than the latest date.
- **REVIEW** means a human must investigate. Party-name differences and Incoterms differences are not automatically declared bank discrepancies.
- **NOT ASSESSED** means the relevant field or source evidence was unavailable or could not be parsed reliably.

## Important UCP 600 boundary

This is not a UCP 600 compliance opinion, bank examination, documentary-credit guarantee or legal advice. UCP 600 examination is contextual: data in documents need not be identical in every respect, but must not conflict with the credit and the documents must be examined against the credit and one another. It is incorrect to treat every spelling, punctuation or abbreviation difference as an automatic discrepancy.

The checker does not decide whether a presentation is compliant, whether an amendment is effective, whether originals / copies satisfy the credit, whether signatures or endorsements are acceptable, or whether a bank will honour a drawing. Operators must examine the complete credit, all amendments, original documents, field 46A and 47A conditions, presentation requirements and applicable bank practices with a qualified documentary-credit professional.

## Data handling and limitations

- The submitted MT700 text is used for the request only. The route does not insert it as a shipment document or persist the report.
- The checker does not call an external AI provider.
- It does not change approved shipment data, approve a document, send an email, submit documents to a bank or initiate payment.
- The report is not an append-only audit record. A future persistence feature needs a migration, retention policy, role review, audit-event design and data-protection assessment.
- The document requirement matcher currently recognizes a limited set of document types. Every unrecognized field 46A requirement needs manual review.
- Shipment-date checking requires a usable date already extracted from an approved bill of lading or air waybill; the tool does not infer it from invoice dates.
- Tariff / legal advice and bank-specific documentary-credit practices are outside this module.

## Test coverage

Regression tests cover MT700 tag parsing and continuation lines, common field-option variants, matching values, amount tolerance, currency conflict, latest shipment date and missing document requirements.
