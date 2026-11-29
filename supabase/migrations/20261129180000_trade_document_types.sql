begin;

alter type public.document_type add value if not exists 'credit_note';
alter type public.document_type add value if not exists 'purchase_order';
alter type public.document_type add value if not exists 'certificate_of_origin';
alter type public.document_type add value if not exists 'proforma_invoice';

commit;
