alter table messages add column if not exists attachment_name text, add column if not exists mime_type text,
  add column if not exists file_size bigint, add column if not exists opened_at timestamptz;
alter table messages drop constraint if exists messages_message_type_check, drop constraint if exists messages_have_content;
alter table messages add constraint messages_message_type_check check (message_type in ('text','image','video','file','voice'));
update messages set opened_at = read_at where opened_at is null;

-- Follow to chat. 'none' stays a hard opt-out; 'everyone' still admits non-followers.
create or replace function can_message(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() in (a,b)
   and not exists(select 1 from blocks where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a))
   and coalesce((select who_can_message from user_settings where user_id = case when a=auth.uid() then b else a end),'mutual') <> 'none'
   and (exists(select 1 from follows where follower_id=auth.uid() and following_id = case when a=auth.uid() then b else a end)
     or exists(select 1 from user_settings where user_id = case when a=auth.uid() then b else a end and who_can_message='everyone')) $$;

-- Remove the permissive policies and grants that bypassed chat_open.
drop policy if exists "Users can start conversations" on conversations;
drop policy if exists "Conversation participants can send messages" on messages;
drop policy if exists "Participants can update message receipts" on messages;
drop policy if exists "Senders can edit messages" on messages;
revoke insert, update on conversations, messages from anon, authenticated;
grant insert (user1_id,user2_id) on conversations to authenticated;
grant insert (id,conversation_id,sender_id,content,reply_to_id,message_type,media_url,attachment_name,mime_type,file_size) on messages to authenticated;
grant update (content,is_deleted) on messages to authenticated;

create or replace function guard_message() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if length(trim(new.content)) = 0 and new.media_url is null then raise exception 'Empty message'; end if;
    if new.media_url is not null and new.media_url not like new.conversation_id || '/' || new.sender_id || '/%' then raise exception 'Invalid attachment'; end if;
    if new.reply_to_id is not null and not exists(select 1 from messages where id=new.reply_to_id and conversation_id=new.conversation_id) then raise exception 'Invalid reply'; end if;
    if (select count(*) from messages where sender_id=new.sender_id and created_at > now() - interval '10 seconds') >= 15 then raise exception 'You are sending too fast'; end if;
  elsif new.is_deleted then
    new.content := ''; new.media_url := null; new.attachment_name := null;
  elsif new.content is distinct from old.content then
    if old.is_deleted or not chat_open(old.conversation_id) or length(trim(new.content)) = 0 then raise exception 'Cannot edit'; end if;
    new.is_edited := true; new.updated_at := now();
  end if;
  return new;
end $$;

-- Only touches rows that change, so realtime updates cannot loop.
create or replace function mark_messages(c uuid, seen boolean) returns void language sql security definer set search_path = public as $$
  update messages set delivered_at=coalesce(delivered_at,now()),
    opened_at=case when seen then coalesce(opened_at,now()) else opened_at end,
    read_at=case when seen and coalesce((select read_receipts from user_settings where user_id=auth.uid()),true) then coalesce(read_at,now()) else read_at end
  where conversation_id=c and chat_member(c) and sender_id<>auth.uid() and (delivered_at is null or (seen and opened_at is null)) $$;
create or replace function mark_delivered() returns void language sql security definer set search_path = public as $$
  update messages set delivered_at=now() where delivered_at is null and sender_id<>auth.uid() and chat_member(conversation_id) $$;
create or replace function touch_last_seen() returns void language sql security definer set search_path = public as $$
  update profiles set last_seen_at=now() where id=auth.uid() $$;

drop policy if exists "Users can react to messages" on message_reactions;
create policy "Users can react to messages" on message_reactions for insert to authenticated
  with check (user_id=auth.uid() and exists(select 1 from messages m where m.id=message_id and chat_open(m.conversation_id)));
drop policy if exists "Conversation members can upload attachments" on storage.objects;
create policy "Conversation members can upload attachments" on storage.objects for insert to authenticated
  with check (bucket_id='chat-attachments' and auth.uid()::text=(storage.foldername(name))[2]
    and exists(select 1 from public.conversations c where c.id::text=(storage.foldername(name))[1] and public.chat_open(c.id)));
do $$ begin alter publication supabase_realtime add table public.follows; exception when duplicate_object then null; end $$;
