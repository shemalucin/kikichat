-- Schema refactor. Run AFTER every earlier migration. No table or message is dropped. Safe to run again.
begin;

-- 1. CHAT: one trigger, one policy per action ---------------------------------
-- Two identical triggers updated the conversation twice for every message.
drop trigger if exists messages_update_conversation on public.messages;
drop function if exists public.update_conversation_on_new_message();

drop policy if exists "Conversation participants can read conversations" on public.conversations;
drop policy if exists "Conversation participants can read messages" on public.messages;
-- Messages are soft-deleted (is_deleted). Hard deletes broke replies and chat previews.
drop policy if exists "Senders can delete messages" on public.messages;
revoke delete on public.conversations, public.messages from anon, authenticated;

-- 2. CHAT: relationships that cannot cross conversations ----------------------
alter table public.message_reactions add column if not exists conversation_id uuid;
update public.message_reactions r set conversation_id = m.conversation_id
  from public.messages m where m.id = r.message_id and r.conversation_id is distinct from m.conversation_id;

create or replace function public.set_reaction_conversation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select conversation_id into new.conversation_id from messages where id = new.message_id;
  return new;
end $$;
drop trigger if exists set_reaction_conversation on public.message_reactions;
create trigger set_reaction_conversation before insert or update on public.message_reactions
  for each row execute function public.set_reaction_conversation();

update public.messages m set reply_to_id = null
  where reply_to_id is not null and not exists
    (select 1 from public.messages p where p.id = m.reply_to_id and p.conversation_id = m.conversation_id);
update public.conversations c set last_message_id =
  (select m.id from public.messages m where m.conversation_id = c.id order by m.created_at desc, m.id desc limit 1);

alter table public.messages drop constraint if exists messages_reply_same_conversation, drop constraint if exists messages_reply_to_id_fkey;
alter table public.conversations drop constraint if exists conversations_last_message_same, drop constraint if exists conversations_last_message_id_fkey;
alter table public.message_reactions drop constraint if exists message_reactions_same_conversation, drop constraint if exists message_reactions_message_id_fkey;
alter table public.messages drop constraint if exists messages_id_conversation_key;
alter table public.messages add constraint messages_id_conversation_key unique (id, conversation_id);
-- Constraint names the app uses in its queries are kept.
alter table public.messages add constraint messages_reply_to_id_fkey
  foreign key (reply_to_id, conversation_id) references public.messages (id, conversation_id) on delete set null (reply_to_id);
alter table public.conversations add constraint conversations_last_message_id_fkey
  foreign key (last_message_id, id) references public.messages (id, conversation_id) on delete set null (last_message_id);
alter table public.message_reactions add constraint message_reactions_message_id_fkey
  foreign key (message_id, conversation_id) references public.messages (id, conversation_id) on delete cascade;
alter table public.message_reactions alter column conversation_id set not null;

-- NOT VALID: enforced for new rows without rejecting old ones.
alter table public.messages drop constraint if exists messages_media_matches_type;
alter table public.messages add constraint messages_media_matches_type
  check (is_deleted or (message_type = 'text') = (media_url is null)) not valid;

-- A deleted message stays deleted.
create or replace function public.keep_deleted() returns trigger language plpgsql set search_path = public as $$
begin
  if old.is_deleted and not new.is_deleted then raise exception 'Deleted messages cannot be restored'; end if;
  return new;
end $$;
drop trigger if exists keep_deleted on public.messages;
create trigger keep_deleted before update of is_deleted on public.messages
  for each row execute function public.keep_deleted();

drop policy if exists "Conversation participants can read reactions" on public.message_reactions;
create policy "Conversation participants can read reactions" on public.message_reactions
  for select to authenticated using (public.chat_member(conversation_id));

-- 3. CHAT: the whole chat list in one query, with accurate unread counts ------
create or replace function public.chat_inbox()
returns table (conversation_id uuid, person_id uuid, last_message jsonb, unread bigint)
language sql stable security invoker set search_path = public as $$
  select c.id,
    case when c.user1_id = auth.uid() then c.user2_id else c.user1_id end,
    to_jsonb(m),
    (select count(*) from messages u where u.conversation_id = c.id and u.sender_id <> auth.uid()
       and u.opened_at is null and not u.is_deleted)
  from conversations c
  left join messages m on m.id = c.last_message_id
  where c.user1_id = auth.uid() or c.user2_id = auth.uid()
  order by c.updated_at desc
$$;
revoke all on function public.chat_inbox() from public, anon;
grant execute on function public.chat_inbox() to authenticated;

-- 4. Replies must belong to the same post or story as their comment -----------
update public.replies r set post_id = c.post_id from public.comments c where c.id = r.comment_id and r.post_id <> c.post_id;
update public.story_replies r set story_id = c.story_id from public.story_comments c where c.id = r.comment_id and r.story_id <> c.story_id;
alter table public.replies drop constraint if exists replies_comment_same_post;
alter table public.story_replies drop constraint if exists story_replies_comment_same_story;
alter table public.comments drop constraint if exists comments_id_post_key;
alter table public.comments add constraint comments_id_post_key unique (id, post_id);
alter table public.story_comments drop constraint if exists story_comments_id_story_key;
alter table public.story_comments add constraint story_comments_id_story_key unique (id, story_id);
alter table public.replies add constraint replies_comment_same_post
  foreign key (comment_id, post_id) references public.comments (id, post_id) on delete cascade;
alter table public.story_replies add constraint story_replies_comment_same_story
  foreign key (comment_id, story_id) references public.story_comments (id, story_id) on delete cascade;

-- 5. Indexes: remove duplicates, cover every foreign key ----------------------
drop index if exists public.messages_page, public.conversations_pair, public.comments_post,
  public.likes_post, public.replies_post, public.posts_user_idx, public.message_reactions_message_idx;

create index if not exists conversations_user1_idx on public.conversations (user1_id, updated_at desc);
create index if not exists conversations_user2_idx on public.conversations (user2_id, updated_at desc);
create index if not exists conversations_last_message_idx on public.conversations (last_message_id);
create index if not exists messages_unopened_idx on public.messages (conversation_id, sender_id) where opened_at is null;
create index if not exists messages_undelivered_idx on public.messages (conversation_id, sender_id) where delivered_at is null;
create index if not exists messages_reply_idx on public.messages (reply_to_id) where reply_to_id is not null;
create index if not exists message_reactions_conversation_idx on public.message_reactions (conversation_id);
create index if not exists message_reactions_user_idx on public.message_reactions (user_id);
create index if not exists comments_user_idx on public.comments (user_id);
create index if not exists comment_likes_comment_idx on public.comment_likes (comment_id);
create index if not exists replies_user_idx on public.replies (user_id);
create index if not exists replies_comment_idx on public.replies (comment_id);
create index if not exists notifications_actor_idx on public.notifications (actor_id);
create index if not exists notifications_post_idx on public.notifications (post_id);
create index if not exists post_views_user_idx on public.post_views (user_id);
create index if not exists blocks_blocked_idx on public.blocks (blocked_id);
create index if not exists stories_user_idx on public.stories (user_id, created_at desc);
create index if not exists story_views_viewer_idx on public.story_views (viewer_id);
create index if not exists story_interactions_story_idx on public.story_interactions (story_id);
create index if not exists story_interactions_user_idx on public.story_interactions (user_id);
create index if not exists close_friends_friend_idx on public.close_friends (friend_id);
create index if not exists story_reports_reporter_idx on public.story_reports (reporter_id);
create index if not exists story_likes_user_idx on public.story_likes (user_id);
create index if not exists story_comments_user_idx on public.story_comments (user_id);
create index if not exists story_comment_likes_user_idx on public.story_comment_likes (user_id);
create index if not exists story_replies_story_idx on public.story_replies (story_id);
create index if not exists story_replies_user_idx on public.story_replies (user_id);

-- 6. Post music: clips of 1 to 60 seconds, and trimmed uploads in storage -----
alter table public.posts drop constraint if exists posts_audio_metadata_check;
alter table public.posts add constraint posts_audio_metadata_check check (
  num_nonnulls(audio_track_id, audio_title, audio_artist, audio_artwork_url, audio_stream_url, audio_clip_start_time, audio_clip_duration) = 0
  or (num_nonnulls(audio_track_id, audio_title, audio_artist, audio_stream_url, audio_clip_start_time, audio_clip_duration) = 6
      and audio_clip_start_time >= 0 and audio_clip_duration between 1 and 60));
update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'audio/wav')
  where id = 'post-media' and allowed_mime_types is not null and not ('audio/wav' = any(allowed_mime_types));

commit;
notify pgrst, 'reload schema';
