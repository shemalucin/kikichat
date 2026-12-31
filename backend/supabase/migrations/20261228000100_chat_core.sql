alter table public.profiles
  add column if not exists last_seen_at timestamptz;

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user1_id uuid not null references public.profiles(id) on delete cascade,
  user2_id uuid not null references public.profiles(id) on delete cascade,
  last_message_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_distinct_users check (user1_id <> user2_id)
);

create unique index if not exists conversations_unique_pair_idx
  on public.conversations (least(user1_id, user2_id), greatest(user1_id, user2_id));

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  message_type text not null default 'text'
    check (message_type in ('text', 'image', 'video', 'file', 'voice')),
  media_url text,
  attachment_name text,
  mime_type text,
  file_size bigint check (file_size is null or file_size between 0 and 26214400),
  reply_to_id uuid references public.messages(id) on delete set null,
  is_edited boolean not null default false,
  is_deleted boolean not null default false,
  delivered_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint messages_have_content check (
    char_length(content) <= 4000 and (char_length(content) > 0 or media_url is not null)
  )
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'conversations_last_message_id_fkey'
  ) then
    alter table public.conversations
      add constraint conversations_last_message_id_fkey
      foreign key (last_message_id) references public.messages(id) on delete set null;
  end if;
end;
$$;

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc);
create index if not exists message_reactions_message_idx
  on public.message_reactions (message_id);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;

drop policy if exists "Conversation participants can read conversations" on public.conversations;
drop policy if exists "Users can start conversations" on public.conversations;
drop policy if exists "Conversation participants can read messages" on public.messages;
drop policy if exists "Conversation participants can send messages" on public.messages;
drop policy if exists "Participants can update message receipts" on public.messages;
drop policy if exists "Senders can edit messages" on public.messages;
drop policy if exists "Senders can delete messages" on public.messages;
drop policy if exists "Conversation participants can read reactions" on public.message_reactions;
drop policy if exists "Users can react to messages" on public.message_reactions;
drop policy if exists "Users can remove own reactions" on public.message_reactions;

create policy "Conversation participants can read conversations"
  on public.conversations for select to authenticated
  using (auth.uid() in (user1_id, user2_id));
create policy "Users can start conversations"
  on public.conversations for insert to authenticated
  with check (auth.uid() in (user1_id, user2_id));

create policy "Conversation participants can read messages"
  on public.messages for select to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and auth.uid() in (c.user1_id, c.user2_id)
  ));
create policy "Conversation participants can send messages"
  on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid() and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and auth.uid() in (c.user1_id, c.user2_id)
    )
  );
create policy "Participants can update message receipts"
  on public.messages for update to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and auth.uid() in (c.user1_id, c.user2_id)
  ))
  with check (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and auth.uid() in (c.user1_id, c.user2_id)
  ));
create policy "Senders can edit messages"
  on public.messages for update to authenticated
  using (sender_id = auth.uid()) with check (sender_id = auth.uid());
create policy "Senders can delete messages"
  on public.messages for delete to authenticated using (sender_id = auth.uid());

create policy "Conversation participants can read reactions"
  on public.message_reactions for select to authenticated
  using (exists (
    select 1
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
    where m.id = message_id and auth.uid() in (c.user1_id, c.user2_id)
  ));
create policy "Users can react to messages"
  on public.message_reactions for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
    where m.id = message_id and auth.uid() in (c.user1_id, c.user2_id)
  ));
create policy "Users can remove own reactions"
  on public.message_reactions for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert, delete on public.message_reactions to authenticated;

create or replace function public.update_conversation_on_new_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.conversations
    set last_message_id = new.id, updated_at = new.created_at
    where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists messages_update_conversation on public.messages;
create trigger messages_update_conversation
  after insert on public.messages
  for each row execute function public.update_conversation_on_new_message();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-attachments',
  'chat-attachments',
  false,
  26214400,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'video/mp4', 'video/webm', 'video/quicktime',
    'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav',
    'application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain', 'text/csv'
  ]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Conversation members can read attachments" on storage.objects;
drop policy if exists "Conversation members can upload attachments" on storage.objects;
drop policy if exists "Uploaders can delete attachments" on storage.objects;

create policy "Conversation members can read attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-attachments' and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and auth.uid() in (c.user1_id, c.user2_id)
    )
  );
create policy "Conversation members can upload attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-attachments'
    and auth.uid()::text = (storage.foldername(name))[2]
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and auth.uid() in (c.user1_id, c.user2_id)
    )
  );
create policy "Uploaders can delete attachments"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat-attachments'
    and auth.uid()::text = (storage.foldername(name))[2]
  );

do $$
declare
  table_name text;
begin
  foreach table_name in array array['conversations', 'messages', 'message_reactions']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;
