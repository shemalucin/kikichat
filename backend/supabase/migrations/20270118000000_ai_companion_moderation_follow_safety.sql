-- KikiChat AI companion, moderation foundation, account safety and rolling follow limit.
-- Existing social identities are Supabase Auth UUIDs in public.profiles.
begin;

alter table public.profiles
  add column if not exists account_status text not null default 'active'
    check (account_status in ('active','suspended_review','banned_forever')),
  add column if not exists warning_count integer not null default 0 check (warning_count between 0 and 3),
  add column if not exists suspended_until timestamptz,
  add column if not exists moderation_note text;

revoke select on public.profiles from anon, authenticated;
grant select (id, username, full_name, biography, avatar_url, created_at, updated_at, last_seen_at, website) on public.profiles to anon, authenticated;

create or replace function public.protect_account_safety_fields()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and (
    new.account_status is distinct from old.account_status or
    new.warning_count is distinct from old.warning_count or
    new.suspended_until is distinct from old.suspended_until or
    new.moderation_note is distinct from old.moderation_note
  ) then
    raise exception using errcode = '42501', message = 'account_safety_fields_managed_by_server';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protect_safety_fields on public.profiles;
create trigger profiles_protect_safety_fields before update on public.profiles
for each row execute function public.protect_account_safety_fields();

create table if not exists public.user_ai_companions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  ai_name text not null check (char_length(btrim(ai_name)) between 1 and 32),
  avatar_url text,
  avatar_preset text not null default 'nova'
    check (avatar_preset in ('nova','orbit','pixel','aurora','luna','zen')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_ai_companions enable row level security;
drop policy if exists ai_companion_read_own on public.user_ai_companions;
create policy ai_companion_read_own on public.user_ai_companions for select to authenticated
using (user_id = (select auth.uid()));
drop policy if exists ai_companion_insert_own on public.user_ai_companions;
create policy ai_companion_insert_own on public.user_ai_companions for insert to authenticated
with check (user_id = (select auth.uid()));
drop policy if exists ai_companion_update_own on public.user_ai_companions;
create policy ai_companion_update_own on public.user_ai_companions for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on public.user_ai_companions to authenticated;

create table if not exists public.ai_companion_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(content) between 1 and 8000),
  created_at timestamptz not null default now()
);
create index if not exists ai_companion_messages_history_idx
  on public.ai_companion_messages(user_id, created_at desc);
alter table public.ai_companion_messages enable row level security;
drop policy if exists ai_messages_read_own on public.ai_companion_messages;
create policy ai_messages_read_own on public.ai_companion_messages for select to authenticated
using (user_id = (select auth.uid()));
-- Inserts are performed by the authenticated Render API after validating the token.
grant select on public.ai_companion_messages to authenticated;
revoke insert, update, delete on public.ai_companion_messages from anon, authenticated;

create table if not exists public.user_violations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null,
  severity text not null check (severity in ('low','medium','high','critical')),
  strike_number smallint not null check (strike_number between 1 and 3),
  source_table text,
  source_id uuid,
  summary text not null,
  review_status text not null default 'pending'
    check (review_status in ('pending','confirmed','dismissed','appealed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text
);
create index if not exists user_violations_user_created_idx
  on public.user_violations(user_id, created_at desc);
alter table public.user_violations enable row level security;
drop policy if exists violations_read_own on public.user_violations;
create policy violations_read_own on public.user_violations for select to authenticated
using (user_id = (select auth.uid()));
grant select on public.user_violations to authenticated;
revoke insert, update, delete on public.user_violations from anon, authenticated;

create table if not exists public.moderation_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  source_table text,
  source_id uuid,
  decision text not null,
  confidence numeric(5,4),
  model text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists moderation_logs_created_idx on public.moderation_logs(created_at desc);
alter table public.moderation_logs enable row level security;
revoke all on public.moderation_logs from anon, authenticated;
grant all on public.moderation_logs to service_role;

create table if not exists public.moderation_queue (
  id bigint generated always as identity primary key,
  event_type text not null,
  source_table text not null,
  source_id uuid not null,
  user_id uuid,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','processing','done','failed')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(source_table, source_id, event_type)
);
create index if not exists moderation_queue_pending_idx
  on public.moderation_queue(status, available_at) where status in ('pending','failed');
alter table public.moderation_queue enable row level security;
revoke all on public.moderation_queue from anon, authenticated;
grant all on public.moderation_queue to service_role;

-- Server-only audit trail of follow actions. Unfollowing does not erase the event.
create table if not exists public.follow_action_events (
  id bigint generated always as identity primary key,
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists follow_action_events_window_idx
  on public.follow_action_events(follower_id, created_at desc);
alter table public.follow_action_events enable row level security;
revoke all on public.follow_action_events from anon, authenticated;
grant all on public.follow_action_events to service_role;

create or replace function public.enforce_rolling_follow_limit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare recent_count integer;
begin
  if new.follower_id = new.following_id then
    raise exception using errcode='23514', message='cannot_follow_self';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.follower_id::text, 781923));
  insert into public.follow_action_events(follower_id, following_id)
    values (new.follower_id, new.following_id);
  select count(*) into recent_count
    from public.follow_action_events
    where follower_id = new.follower_id
      and created_at > now() - interval '24 hours';
  if recent_count > 10 then
    raise exception using errcode='P0001', message='daily_follow_limit';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_rolling_follow_limit() from public, anon, authenticated;
drop trigger if exists follows_rolling_daily_cap on public.follows;
create trigger follows_rolling_daily_cap before insert on public.follows
for each row execute function public.enforce_rolling_follow_limit();

-- New user content is held until the moderation worker has checked it.
alter table public.messages add column if not exists moderation_status text not null default 'approved'
  check (moderation_status in ('pending','approved','removed','review'));
alter table public.posts add column if not exists moderation_status text not null default 'approved'
  check (moderation_status in ('pending','approved','removed','review'));
alter table public.post_media add column if not exists moderation_status text not null default 'approved'
  check (moderation_status in ('pending','approved','removed','review'));
alter table public.stories add column if not exists moderation_status text not null default 'approved'
  check (moderation_status in ('pending','approved','removed','review'));

create or replace function public.block_inactive_user_content()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = coalesce(to_jsonb(new)->>'user_id', to_jsonb(new)->>'sender_id', to_jsonb(new)->>'follower_id')::uuid and p.account_status = 'active') then
    raise exception using errcode='42501', message='account_not_active';
  end if;
  return new;
end;
$$;
revoke all on function public.block_inactive_user_content() from public, anon, authenticated;
drop trigger if exists profiles_active_messages on public.messages;
create trigger profiles_active_messages before insert on public.messages for each row execute function public.block_inactive_user_content();
drop trigger if exists profiles_active_posts on public.posts;
create trigger profiles_active_posts before insert on public.posts for each row execute function public.block_inactive_user_content();
drop trigger if exists profiles_active_stories on public.stories;
create trigger profiles_active_stories before insert on public.stories for each row execute function public.block_inactive_user_content();
drop trigger if exists profiles_active_follows on public.follows;
create trigger profiles_active_follows before insert on public.follows for each row execute function public.block_inactive_user_content();
drop trigger if exists profiles_active_comments on public.comments;
create trigger profiles_active_comments before insert on public.comments for each row execute function public.block_inactive_user_content();
drop trigger if exists profiles_active_replies on public.replies;
create trigger profiles_active_replies before insert on public.replies for each row execute function public.block_inactive_user_content();
drop trigger if exists profiles_active_likes on public.likes;
create trigger profiles_active_likes before insert on public.likes for each row execute function public.block_inactive_user_content();
drop trigger if exists profiles_active_story_comments on public.story_comments;
create trigger profiles_active_story_comments before insert on public.story_comments for each row execute function public.block_inactive_user_content();
drop trigger if exists profiles_active_story_interactions on public.story_interactions;
create trigger profiles_active_story_interactions before insert on public.story_interactions for each row execute function public.block_inactive_user_content();

create or replace function public.queue_user_content_moderation()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare media boolean := false;
begin
  if tg_table_name = 'messages' then
    media := new.message_type in ('image','video') or new.media_url is not null;
    new.moderation_status := 'pending';
    insert into public.moderation_queue(event_type,source_table,source_id,user_id,payload)
      values (case when media then 'media' else 'text' end, tg_table_name, new.id, new.sender_id,
        jsonb_build_object('content', new.content, 'media_url', new.media_url, 'message_type', new.message_type))
      on conflict do nothing;
  elsif tg_table_name = 'posts' then
    media := new.media_url is not null or coalesce(array_length(new.media_urls,1),0) > 0;
    new.moderation_status := 'pending';
    insert into public.moderation_queue(event_type,source_table,source_id,user_id,payload)
      values (case when media then 'media' else 'text' end, tg_table_name, new.id, new.user_id,
        jsonb_build_object('content', new.caption, 'media_url', new.media_url, 'media_urls', new.media_urls, 'media_type', new.media_type))
      on conflict do nothing;
  elsif tg_table_name = 'post_media' then
    new.moderation_status := 'pending';
    insert into public.moderation_queue(event_type,source_table,source_id,user_id,payload)
      select 'media', tg_table_name, new.id, p.user_id, jsonb_build_object('media_url',new.media_url,'post_id',new.post_id)
      from public.posts p where p.id=new.post_id
      on conflict do nothing;
  elsif tg_table_name = 'stories' then
    new.moderation_status := 'pending';
    insert into public.moderation_queue(event_type,source_table,source_id,user_id,payload)
      values (case when new.media_url is not null and new.media_type in ('image','video') then 'media' else 'text' end,
        tg_table_name, new.id, new.user_id, jsonb_build_object('content',new.caption,'media_url',new.media_url,'media_type',new.media_type))
      on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.queue_user_content_moderation() from public, anon, authenticated;
drop trigger if exists messages_queue_moderation on public.messages;
create trigger messages_queue_moderation before insert on public.messages
for each row execute function public.queue_user_content_moderation();
drop trigger if exists posts_queue_moderation on public.posts;
create trigger posts_queue_moderation before insert on public.posts
for each row execute function public.queue_user_content_moderation();
drop trigger if exists post_media_queue_moderation on public.post_media;
create trigger post_media_queue_moderation before insert on public.post_media
for each row execute function public.queue_user_content_moderation();
drop trigger if exists stories_queue_moderation on public.stories;
create trigger stories_queue_moderation before insert on public.stories
for each row execute function public.queue_user_content_moderation();

-- Replace broad public-read policies so pending/removed content is never returned by the Data API.
drop policy if exists msg_read on public.messages;
create policy msg_read on public.messages for select to authenticated
using (
  moderation_status = 'approved'
  and exists (select 1 from public.conversations c
    where c.id = conversation_id and (select auth.uid()) in (c.user1_id,c.user2_id))
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active')
);
drop policy if exists "Posts are public" on public.posts;
drop policy if exists hide_blocked on public.posts;
create policy posts_visible_approved on public.posts for select to anon, authenticated
using (moderation_status = 'approved' and not public.hidden_from_me(user_id));
drop policy if exists "Post media are public" on public.post_media;
create policy post_media_visible_approved on public.post_media for select to anon, authenticated
using (moderation_status = 'approved' and exists (
  select 1 from public.posts p where p.id = post_id and p.moderation_status = 'approved'
));
drop policy if exists stories_read on public.stories;
create policy stories_read on public.stories for select to authenticated
using (moderation_status = 'approved' and expires_at > now() and public.can_see_story(user_id,audience));

-- Private avatar storage; user can only manage files in their own folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ai-companion-avatars','ai-companion-avatars',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists ai_avatar_read_own on storage.objects;
create policy ai_avatar_read_own on storage.objects for select to authenticated
using (bucket_id='ai-companion-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists ai_avatar_insert_own on storage.objects;
create policy ai_avatar_insert_own on storage.objects for insert to authenticated
with check (bucket_id='ai-companion-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists ai_avatar_update_own on storage.objects;
create policy ai_avatar_update_own on storage.objects for update to authenticated
using (bucket_id='ai-companion-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check (bucket_id='ai-companion-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ai_companion_messages') then
    alter publication supabase_realtime add table public.ai_companion_messages;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
