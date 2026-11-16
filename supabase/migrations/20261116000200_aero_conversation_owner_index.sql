-- Supporting index for the aero_conversations.created_by foreign key.
create index if not exists idx_aero_conversations_created_by
  on public.aero_conversations(created_by);
