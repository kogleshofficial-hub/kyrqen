-- Supporting trade documents must be linked to an existing shipment before approval.
-- This database guard prevents a direct approval RPC from creating a new shipment
-- from a credit note, purchase order, certificate, or other supporting record.

begin;

create or replace function private.prevent_supporting_document_auto_shipment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_subtype text;
begin
  if new.extraction_review_status = 'approved'
     and old.extraction_review_status is distinct from 'approved'
     and old.shipment_id is null then
    v_subtype := new.extracted_data #>> '{document_specific_fields,document_subtype}';

    if v_subtype = any (array[
      'credit_note',
      'purchase_order',
      'proforma_invoice',
      'certificate_of_origin',
      'arrival_notice',
      'booking_confirmation',
      'shipping_instruction',
      'proof_of_delivery'
    ]) then
      raise exception using
        errcode = '55000',
        message = 'This supporting trade document must be linked to an existing shipment before approval. It cannot create a new shipment.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.prevent_supporting_document_auto_shipment() from public, anon, authenticated;

drop trigger if exists documents_prevent_supporting_document_auto_shipment on public.documents;
create trigger documents_prevent_supporting_document_auto_shipment
before update of shipment_id, extraction_review_status, extracted_data
on public.documents
for each row
execute function private.prevent_supporting_document_auto_shipment();

commit;
