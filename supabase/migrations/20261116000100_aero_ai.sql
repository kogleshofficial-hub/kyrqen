-- AERO AI conversation storage for Kyrqen.
-- User-private conversations inside an organization. All access is enforced by RLS.

begin;

create table if not exists public.aero_conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table if not exists public.aero_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  conversation_id uuid not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) between 1 and 16000),
  model text check (model is null or length(model) <= 120),
  created_at timestamptz not null default now(),
  foreign key (organization_id, conversation_id)
    references public.aero_conversations(organization_id, id)
    on delete cascade
);

create index if not exists idx_aero_conversations_owner_updated
  on public.aero_conversations(organization_id, created_by, updated_at desc);

create index if not exists idx_aero_messages_conversation_created
  on public.aero_messages(organization_id, conversation_id, created_at asc);

create index if not exists idx_aero_messages_owner_created
  on public.aero_messages(created_by, created_at desc);

alter table public.aero_conversations enable row level security;
alter table public.aero_messages enable row level security;

revoke all on public.aero_conversations, public.aero_messages from anon, authenticated;
grant usage on schema public to authenticated;

grant select, insert, update, delete
  on public.aero_conversations to authenticated;
grant select, insert
  on public.aero_messages to authenticated;

drop policy if exists aero_conversations_select_own on public.aero_conversations;
create policy aero_conversations_select_own
  on public.aero_conversations
  for select to authenticated
  using (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id)
  );

drop policy if exists aero_conversations_insert_own on public.aero_conversations;
create policy aero_conversations_insert_own
  on public.aero_conversations
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id)
  );

drop policy if exists aero_conversations_update_own on public.aero_conversations;
create policy aero_conversations_update_own
  on public.aero_conversations
  for update to authenticated
  using (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id)
  )
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id)
  );

drop policy if exists aero_conversations_delete_own on public.aero_conversations;
create policy aero_conversations_delete_own
  on public.aero_conversations
  for delete to authenticated
  using (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id)
  );

drop policy if exists aero_messages_select_own on public.aero_messages;
create policy aero_messages_select_own
  on public.aero_messages
  for select to authenticated
  using (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id)
    and exists (
      select 1
      from public.aero_conversations as conversation
      where conversation.id = aero_messages.conversation_id
        and conversation.organization_id = aero_messages.organization_id
        and conversation.created_by = (select auth.uid())
    )
  );

drop policy if exists aero_messages_insert_own on public.aero_messages;
create policy aero_messages_insert_own
  on public.aero_messages
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_org_member(organization_id)
    and exists (
      select 1
      from public.aero_conversations as conversation
      where conversation.id = aero_messages.conversation_id
        and conversation.organization_id = aero_messages.organization_id
        and conversation.created_by = (select auth.uid())
    )
  );

commit;
