begin;

create or replace function private.prevent_supporting_document_orphan_approval()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_shipment_created_at timestamptz;
begin
  if old.extraction_review_status = 'pending'
     and new.extraction_review_status = 'approved'
     and old.document_type in (
       'credit_note'::public.document_type,
       'purchase_order'::public.document_type,
       'certificate_of_origin'::public.document_type,
       'proforma_invoice'::public.document_type
     ) then
    if new.shipment_id is null then
      raise exception using
        errcode = '55000',
        message = 'This supporting document must be linked to an existing shipment before approval.';
    end if;

    select s.created_at
      into v_shipment_created_at
      from public.shipments as s
     where s.organization_id = old.organization_id
       and s.id = new.shipment_id;

    if not found or v_shipment_created_at is null or v_shipment_created_at >= old.created_at then
      raise exception using
        errcode = '55000',
        message = 'Supporting documents cannot create a new shipment. Link this document to an existing shipment and review it again.';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists documents_require_existing_shipment_for_supporting_docs on public.documents;
create trigger documents_require_existing_shipment_for_supporting_docs
before update of extraction_review_status on public.documents
for each row
execute function private.prevent_supporting_document_orphan_approval();

commit;
