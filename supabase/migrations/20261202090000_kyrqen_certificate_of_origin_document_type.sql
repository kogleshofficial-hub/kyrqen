-- Promote Certificates of Origin to a first-class document type.
-- Existing document rows, tenant RLS policies and approval gates remain unchanged.
alter type public.document_type add value if not exists 'certificate_of_origin';
