-- Deliver direct-message notifications through the same private, preference-aware inbox.
begin;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in ('like','comment','follow','reply','comment_like','mention','message',
    'moderation_warning','moderation_suspension','moderation_restored',
    'follow_limit','story','reel','media_live','system')
) not valid;
alter table public.notification_preferences add column if not exists messages boolean not null default true;

create or replace function public.guard_notification_delivery()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare prefs public.notification_preferences;
begin
  if new.category = 'system' or new.type in ('moderation_warning','moderation_suspension','moderation_restored','follow_limit','media_live') then
    new.category := 'system';
    new.priority := case when new.type = 'moderation_suspension' then 'critical' else 'high' end;
    return new;
  end if;
  if new.actor_id is not null and exists (
    select 1 from public.blocks b where
      (b.blocker_id = new.recipient_id and b.blocked_id = new.actor_id) or
      (b.blocker_id = new.actor_id and b.blocked_id = new.recipient_id)
  ) then return null; end if;
  select * into prefs from public.notification_preferences where user_id = new.recipient_id;
  if not found then return new; end if;
  if (new.type in ('like','comment_like') and not prefs.likes)
    or (new.type in ('comment','reply') and not prefs.comments)
    or (new.type = 'follow' and not prefs.follows)
    or (new.type = 'mention' and not prefs.mentions)
    or (new.type = 'story' and not prefs.stories)
    or (new.type = 'reel' and not prefs.reels)
    or (new.type = 'message' and not prefs.messages)
  then return null; end if;
  return new;
end;
$$;
revoke all on function public.guard_notification_delivery() from public, anon, authenticated;

create or replace function public.notify_message_recipient()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare recipient uuid;
declare summary text;
begin
  select case when c.user1_id = new.sender_id then c.user2_id else c.user1_id end
    into recipient
  from public.conversations c
  where c.id = new.conversation_id
    and (c.user1_id = new.sender_id or c.user2_id = new.sender_id);
  if recipient is null or recipient = new.sender_id then return new; end if;
  summary := case
    when new.message_type = 'image' then 'Sent you a photo'
    when new.message_type = 'video' then 'Sent you a video'
    when new.message_type in ('audio','voice') then 'Sent you a voice message'
    when new.message_type = 'file' then 'Sent you a file'
    else left(coalesce(new.content, 'Sent you a message'), 160)
  end;
  insert into public.notifications (
    recipient_id, actor_id, type, category, title, body, target_url, group_key, metadata
  ) values (
    recipient, new.sender_id, 'message', 'social', 'New message', summary,
    '#/chat/' || new.sender_id::text,
    'message:' || new.conversation_id::text,
    jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id)
  );
  return new;
end;
$$;
revoke all on function public.notify_message_recipient() from public, anon, authenticated;
drop trigger if exists messages_notify_recipient on public.messages;
create trigger messages_notify_recipient after insert on public.messages
for each row execute function public.notify_message_recipient();
commit;
