begin;

alter table public.inbound_email_events
  add column if not exists processing_started_at timestamptz,
  add column if not exists processing_attempts integer not null default 0;

do $constraints$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'inbound_email_events_processing_attempts_check'
  ) then
    alter table public.inbound_email_events
      add constraint inbound_email_events_processing_attempts_check
      check (processing_attempts between 0 and 1000);
  end if;
end
$constraints$;

create index if not exists idx_inbound_email_events_processing_lease
  on public.inbound_email_events(processing_started_at)
  where processing_status = 'processing';

comment on column public.inbound_email_events.processing_started_at is
  'Lease timestamp for inbound event processing. Events left processing for over five minutes can be safely retried.';
comment on column public.inbound_email_events.processing_attempts is
  'Count of successful claims for provider retry and processing observability.';

commit;
