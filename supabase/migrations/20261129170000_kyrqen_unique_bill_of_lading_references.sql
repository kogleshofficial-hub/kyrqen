begin;

-- Enforce organization-scoped uniqueness for normalized master and house B/L
-- references. Blank strings are ignored; case and whitespace differences are not
-- allowed to bypass duplicate detection.
create unique index if not exists shipments_org_bill_of_lading_normalized_uidx
  on public.shipments (
    organization_id,
    upper(regexp_replace(btrim(bill_of_lading_number), '[[:space:]]+', '', 'g'))
  )
  where nullif(btrim(bill_of_lading_number), '') is not null;

create unique index if not exists shipments_org_house_bill_normalized_uidx
  on public.shipments (
    organization_id,
    upper(regexp_replace(btrim(house_bill_of_lading_number), '[[:space:]]+', '', 'g'))
  )
  where nullif(btrim(house_bill_of_lading_number), '') is not null;

commit;
