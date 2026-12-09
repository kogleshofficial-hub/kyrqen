begin;

alter table public.inbound_email_events
  add column if not exists internet_message_id text,
  add column if not exists in_reply_to text,
  add column if not exists references_header text[] not null default array[]::text[],
  add column if not exists thread_root_id text,
  add column if not exists match_source text not null default 'none';

do $constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'inbound_email_events_match_source_check'
  ) then
    alter table public.inbound_email_events
      add constraint inbound_email_events_match_source_check
      check (match_source in ('explicit_reference', 'reply_thread', 'none', 'ambiguous'));
  end if;
end
$constraints$;

create index if not exists idx_inbound_email_events_org_internet_message_id
  on public.inbound_email_events(organization_id, internet_message_id)
  where internet_message_id is not null;

create index if not exists idx_inbound_email_events_org_thread_root
  on public.inbound_email_events(organization_id, thread_root_id)
  where thread_root_id is not null;

comment on column public.inbound_email_events.internet_message_id is
  'Normalized RFC Message-ID header for deterministic reply-thread binding.';

comment on column public.inbound_email_events.references_header is
  'Normalized RFC References message-id chain. Used only to inherit an existing unique shipment match.';

comment on column public.inbound_email_events.thread_root_id is
  'Normalized root Message-ID inferred from References, In-Reply-To or Message-ID.';

comment on column public.inbound_email_events.match_source is
  'Records whether a shipment was matched by an explicit reference, a prior matched email in the reply chain, or not matched.';

commit;
