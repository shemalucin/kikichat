-- Final reconciliation against the live KikiChat schema.
-- Additive/normalizing only: preserve all user rows and storage objects.
begin;

-- 1. Keep the live conversation-participant feature in version control.
create table if not exists public.conversation_participants (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  is_pinned boolean default false,
  is_muted boolean default false,
  last_read_at timestamptz,
  constraint conversation_participants_conversation_id_user_id_key unique (conversation_id, user_id)
);
create index if not exists participants_conversation_idx
  on public.conversation_participants (conversation_id);
create index if not exists participants_user_idx
  on public.conversation_participants (user_id);
alter table public.conversation_participants enable row level security;

drop policy if exists "Users can view their participant records" on public.conversation_participants;
create policy "Users can view their participant records"
  on public.conversation_participants for select
  using (user_id = auth.uid());
drop policy if exists "Users can update their participant records" on public.conversation_participants;
create policy "Users can update their participant records"
  on public.conversation_participants for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, update on public.conversation_participants to authenticated;

-- Trigger writes both participant rows atomically when a conversation is created.
create or replace function public.create_conversation_participants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversation_participants (conversation_id, user_id)
  values (new.id, new.user1_id), (new.id, new.user2_id)
  on conflict (conversation_id, user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.create_conversation_participants() from public, anon, authenticated;
drop trigger if exists on_conversation_create on public.conversations;
create trigger on_conversation_create
  after insert on public.conversations
  for each row execute function public.create_conversation_participants();

-- 2. Remove duplicate chat triggers; retain the canonical local migration triggers.
-- bump_conversation is the single AFTER INSERT trigger for conversation previews.
drop trigger if exists on_message_insert on public.messages;
drop function if exists public.update_conversation_timestamp();

-- set_reaction_conversation handles INSERT and UPDATE; the older INSERT-only
-- trigger performed the same assignment a second time.
drop trigger if exists kc_reaction_conversation on public.message_reactions;
drop function if exists public.reaction_set_conversation();

-- Keep the updated_at helper used for message receipt/status updates, and track it.
create or replace function public.messages_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.content is distinct from old.content then
    new.is_edited := true;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists kc_messages_before_update on public.messages;
create trigger kc_messages_before_update
  before update on public.messages
  for each row execute function public.messages_before_update();

-- 3. Normalize KikiChat policy names and remove overlapping duplicates.
drop policy if exists blocks_read on public.blocks;
drop policy if exists blocks_insert on public.blocks;
drop policy if exists blocks_delete on public.blocks;
drop policy if exists nt_update_own on public.notifications;

drop policy if exists kc_conv_new on public.conversations;
drop policy if exists kc_conv_read on public.conversations;
drop policy if exists chat_read on public.conversations;
drop policy if exists chat_create on public.conversations;
create policy chat_read on public.conversations
  for select using (auth.uid() in (user1_id, user2_id));
create policy chat_create on public.conversations
  for insert with check (public.can_message(user1_id, user2_id));

drop policy if exists kc_msg_read on public.messages;
drop policy if exists kc_msg_send on public.messages;
drop policy if exists kc_msg_edit on public.messages;
drop policy if exists msg_read on public.messages;
drop policy if exists msg_send on public.messages;
drop policy if exists msg_change on public.messages;
create policy msg_read on public.messages
  for select using (public.chat_member(conversation_id));
create policy msg_send on public.messages
  for insert with check (sender_id = auth.uid() and public.chat_open(conversation_id));
create policy msg_change on public.messages
  for update using (sender_id = auth.uid()) with check (sender_id = auth.uid());

drop policy if exists kc_react_read on public.message_reactions;
drop policy if exists kc_react_add on public.message_reactions;
drop policy if exists kc_react_remove on public.message_reactions;
drop policy if exists "Conversation participants can read reactions" on public.message_reactions;
drop policy if exists "Users can react to messages" on public.message_reactions;
drop policy if exists "Users can remove own reactions" on public.message_reactions;
create policy "Conversation participants can read reactions"
  on public.message_reactions for select
  using (public.chat_member(conversation_id));
create policy "Users can react to messages"
  on public.message_reactions for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.chat_open(m.conversation_id)
    )
  );
create policy "Users can remove own reactions"
  on public.message_reactions for delete
  using (user_id = auth.uid());

drop policy if exists kc_wallpaper_own on public.chat_wallpapers;
drop policy if exists own_wallpapers on public.chat_wallpapers;
create policy own_wallpapers on public.chat_wallpapers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Remove duplicate chat-attachment policies. The migration-owned policies below
-- enforce the same membership/uploader rules and remain the single source of truth.
drop policy if exists kc_files_add on storage.objects;
drop policy if exists kc_files_read on storage.objects;
drop policy if exists kc_files_remove on storage.objects;

-- 4. Restore the local migration's intended storage allowlist.
update storage.buckets
set public = false,
    file_size_limit = 26214400,
    allowed_mime_types = array[
      'image/jpeg','image/png','image/webp','image/gif',
      'video/mp4','video/webm','video/quicktime',
      'audio/webm','audio/ogg','audio/mpeg','audio/mp4','audio/wav',
      'application/pdf','application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain','text/csv'
    ]
where id = 'chat-attachments';

-- 5. Normalize constraints to the names and checks used by the local migrations.
do $$
begin
  if exists (select 1 from pg_constraint where conrelid='public.conversations'::regclass and conname='conversations_two_people')
     and not exists (select 1 from pg_constraint where conrelid='public.conversations'::regclass and conname='conversations_distinct_users') then
    alter table public.conversations rename constraint conversations_two_people to conversations_distinct_users;
  elsif not exists (select 1 from pg_constraint where conrelid='public.conversations'::regclass and conname='conversations_distinct_users') then
    alter table public.conversations add constraint conversations_distinct_users check (user1_id <> user2_id) not valid;
  end if;

  if exists (select 1 from pg_constraint where conrelid='public.messages'::regclass and conname='messages_type_check')
     and not exists (select 1 from pg_constraint where conrelid='public.messages'::regclass and conname='messages_message_type_check') then
    alter table public.messages rename constraint messages_type_check to messages_message_type_check;
  elsif not exists (select 1 from pg_constraint where conrelid='public.messages'::regclass and conname='messages_message_type_check') then
    alter table public.messages add constraint messages_message_type_check
      check (message_type in ('text','image','video','file','voice')) not valid;
  end if;
end;
$$;
alter table public.conversations validate constraint conversations_distinct_users;
alter table public.messages validate constraint messages_message_type_check;

alter table public.messages drop constraint if exists messages_media_matches_type;
alter table public.messages add constraint messages_media_matches_type
  check (is_deleted or (message_type = 'text') = (media_url is null)) not valid;

-- 6. Remove redundant indexes and align index definitions with the source schema.
alter table public.conversations drop constraint if exists conversations_user1_id_user2_id_key;
drop index if exists public.conversations_pair;
drop index if exists public.messages_conversation_created;
drop index if exists public.messages_conversation_idx;
drop index if exists public.chat_wallpapers_user_scope;
drop index if exists public.user_settings_user_id_key;

drop index if exists public.conversations_user1_idx;
create index conversations_user1_idx
  on public.conversations (user1_id, updated_at desc);
drop index if exists public.conversations_user2_idx;
create index conversations_user2_idx
  on public.conversations (user2_id, updated_at desc);

commit;
notify pgrst, 'reload schema';
