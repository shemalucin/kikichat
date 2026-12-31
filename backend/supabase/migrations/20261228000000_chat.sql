create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  user1_id uuid not null references profiles(id) on delete cascade,
  user2_id uuid not null references profiles(id) on delete cascade,
  last_message_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (user1_id <> user2_id)
);
create unique index if not exists conversations_pair on conversations (least(user1_id,user2_id), greatest(user1_id,user2_id));
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  content text not null default '' check (length(content) <= 4000),
  message_type text not null default 'text' check (message_type = 'text'),
  media_url text,
  reply_to_id uuid references messages(id) on delete set null,
  is_edited boolean not null default false,
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz,
  read_at timestamptz
);
create index if not exists messages_page on messages (conversation_id, created_at desc);
alter table conversations drop constraint if exists conversations_last_message_id_fkey;
alter table conversations add constraint conversations_last_message_id_fkey foreign key (last_message_id) references messages(id) on delete set null;

create or replace function is_mutual(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from follows where follower_id=a and following_id=b)
     and exists(select 1 from follows where follower_id=b and following_id=a) $$;
create or replace function chat_member(c uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from conversations where id=c and auth.uid() in (user1_id,user2_id)) $$;
create or replace function chat_open(c uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from conversations where id=c and auth.uid() in (user1_id,user2_id) and is_mutual(user1_id,user2_id)) $$;

create or replace function guard_message() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if length(trim(new.content)) = 0 then raise exception 'Empty message'; end if;
    if new.reply_to_id is not null and not exists(select 1 from messages where id=new.reply_to_id and conversation_id=new.conversation_id) then
      raise exception 'Invalid reply'; end if;
    if (select count(*) from messages where sender_id=new.sender_id and created_at > now() - interval '10 seconds') >= 15 then
      raise exception 'You are sending too fast'; end if;
  elsif new.is_deleted then
    new.content := ''; new.updated_at := now();
  elsif new.content is distinct from old.content then
    if old.is_deleted or not chat_open(old.conversation_id) or length(trim(new.content)) = 0 then raise exception 'Cannot edit'; end if;
    new.is_edited := true; new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists guard_message on messages;
create trigger guard_message before insert or update on messages for each row execute function guard_message();

create or replace function bump_conversation() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update conversations set last_message_id=new.id, updated_at=new.created_at where id=new.conversation_id;
  return new;
end $$;
drop trigger if exists bump_conversation on messages;
create trigger bump_conversation after insert on messages for each row execute function bump_conversation();

create or replace function mark_messages(c uuid, seen boolean) returns void language sql security definer set search_path = public as $$
  update messages set delivered_at=coalesce(delivered_at,now()), read_at=case when seen then coalesce(read_at,now()) else read_at end
  where conversation_id=c and chat_member(c) and sender_id<>auth.uid() and (delivered_at is null or (seen and read_at is null)) $$;

alter table conversations enable row level security;
alter table messages enable row level security;
drop policy if exists chat_read on conversations;
create policy chat_read on conversations for select using (auth.uid() in (user1_id,user2_id));
drop policy if exists chat_create on conversations;
create policy chat_create on conversations for insert with check (auth.uid() in (user1_id,user2_id) and is_mutual(user1_id,user2_id));
drop policy if exists msg_read on messages;
create policy msg_read on messages for select using (chat_member(conversation_id));
drop policy if exists msg_send on messages;
create policy msg_send on messages for insert with check (sender_id=auth.uid() and chat_open(conversation_id));
drop policy if exists msg_change on messages;
create policy msg_change on messages for update using (sender_id=auth.uid()) with check (sender_id=auth.uid());
revoke insert, update on conversations, messages from anon, authenticated;
grant insert (user1_id,user2_id) on conversations to authenticated;
grant insert (conversation_id,sender_id,content,reply_to_id) on messages to authenticated;
grant update (content,is_deleted) on messages to authenticated;
do $$ declare t text; begin
  foreach t in array array['conversations','messages'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;
