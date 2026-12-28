-- KikiChat end-to-end notifications: realtime-ready rows, preferences and system alerts.
begin;

alter table public.notifications
  add column if not exists category text not null default 'social',
  add column if not exists title text,
  add column if not exists body text,
  add column if not exists target_url text,
  add column if not exists priority text not null default 'normal'
    check (priority in ('normal','high','critical')),
  add column if not exists group_key text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in ('like','comment','follow','reply','comment_like','mention',
    'moderation_warning','moderation_suspension','moderation_restored',
    'follow_limit','story','reel','media_live','system')
) not valid;

create index if not exists notifications_recipient_unread_created_idx
  on public.notifications(recipient_id, read, created_at desc);
create index if not exists notifications_category_created_idx
  on public.notifications(recipient_id, category, created_at desc);

create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  likes boolean not null default true,
  comments boolean not null default true,
  follows boolean not null default true,
  mentions boolean not null default true,
  stories boolean not null default false,
  reels boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
drop policy if exists notification_preferences_read_own on public.notification_preferences;
create policy notification_preferences_read_own on public.notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists notification_preferences_insert_own on public.notification_preferences;
create policy notification_preferences_insert_own on public.notification_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists notification_preferences_update_own on public.notification_preferences;
create policy notification_preferences_update_own on public.notification_preferences
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update on public.notification_preferences to authenticated;

-- A user's notification rows are private. System/moderation notifications cannot be deleted by clients.
drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_delete_own on public.notifications for delete to authenticated
  using (recipient_id = (select auth.uid()) and category <> 'system');
drop policy if exists notifications_insert_service_only on public.notifications;
create policy notifications_insert_service_only on public.notifications for insert to authenticated
  with check (false);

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
  then return null; end if;
  return new;
end;
$$;
revoke all on function public.guard_notification_delivery() from public, anon, authenticated;
drop trigger if exists notifications_guard_delivery on public.notifications;
create trigger notifications_guard_delivery before insert on public.notifications
for each row execute function public.guard_notification_delivery();

-- AI moderation violations create user-visible warnings, while audit data stays private.
create or replace function public.notify_user_violation()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare msg text;
begin
  msg := case new.strike_number
    when 1 then 'Please keep KikiChat safe and respectful. Repeated violations may lead to account restrictions.'
    when 2 then 'This is your final warning. Another confirmed violation may suspend your account.'
    else 'Your account is suspended and under review for 15 days.'
  end;
  insert into public.notifications(recipient_id, actor_id, type, category, title, body, priority, target_url, metadata)
  values(new.user_id, null,
    case when new.strike_number >= 3 then 'moderation_suspension' else 'moderation_warning' end,
    'system', case when new.strike_number >= 3 then 'Account suspended' else 'Community safety warning' end,
    msg, case when new.strike_number >= 3 then 'critical' else 'high' end,
    '#/settings/security', jsonb_build_object('violation_id',new.id,'strike',new.strike_number));
  return new;
end;
$$;
revoke all on function public.notify_user_violation() from public, anon, authenticated;
drop trigger if exists user_violation_notification on public.user_violations;
create trigger user_violation_notification after insert on public.user_violations
for each row execute function public.notify_user_violation();

create or replace function public.notify_account_restoration()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.account_status = 'suspended_review' and new.account_status = 'active' then
    insert into public.notifications(recipient_id, type, category, title, body, priority, target_url)
    values(new.id,'moderation_restored','system','Account restored',
      'Your account has been restored after review. Please continue following the community guidelines.',
      'high','#/settings/security');
  end if;
  return new;
end;
$$;
revoke all on function public.notify_account_restoration() from public, anon, authenticated;
drop trigger if exists account_restoration_notification on public.profiles;
create trigger account_restoration_notification after update of account_status on public.profiles
for each row execute function public.notify_account_restoration();

-- The 11th follow is rejected without rolling back the notification. The frontend
-- detects the empty INSERT result and displays the same limit message.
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
  select count(*) into recent_count from public.follow_action_events
    where follower_id = new.follower_id and created_at > now() - interval '24 hours';
  if recent_count > 10 then
    insert into public.notifications(recipient_id, type, category, title, body, priority, target_url)
    values(new.follower_id,'follow_limit','system','Daily follow limit reached',
      'You are not allowed to follow more than 10 users per day.','high','#/notifications');
    return null;
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_rolling_follow_limit() from public, anon, authenticated;

-- New story/reel publications notify followers, subject to per-user preferences.
create or replace function public.notify_followers_of_story()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.notifications(recipient_id, actor_id, type, category, title, body, target_url, group_key, metadata)
  select f.follower_id, new.user_id,
    case when coalesce(new.media_type,'') in ('video','reel') then 'reel' else 'story' end,
    'social',
    case when coalesce(new.media_type,'') in ('video','reel') then 'New reel' else 'New story' end,
    case when coalesce(new.media_type,'') in ('video','reel') then 'Someone you follow shared a new reel.' else 'Someone you follow shared a new story.' end,
    '#/notifications', 'story:'||new.id::text, jsonb_build_object('story_id',new.id)
  from public.follows f where f.following_id = new.user_id;
  return new;
end;
$$;
revoke all on function public.notify_followers_of_story() from public, anon, authenticated;
drop trigger if exists stories_notify_followers on public.stories;
create trigger stories_notify_followers after insert on public.stories
for each row execute function public.notify_followers_of_story();

-- A post/reel becomes live only after moderation approves it.
create or replace function public.notify_reel_live()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.moderation_status is distinct from 'approved' and new.moderation_status = 'approved'
    and new.media_type in ('video','reel') then
    insert into public.notifications(recipient_id, actor_id, type, category, title, body, target_url, group_key, metadata)
    values(new.user_id,null,'media_live','system','Your reel is live',
      'Your video has finished processing and is now available.',
      '#/p/'||new.id::text,'reel-live:'||new.id::text,jsonb_build_object('post_id',new.id));
  end if;
  return new;
end;
$$;
revoke all on function public.notify_reel_live() from public, anon, authenticated;
drop trigger if exists posts_notify_reel_live on public.posts;
create trigger posts_notify_reel_live after update of moderation_status on public.posts
for each row execute function public.notify_reel_live();

-- Legacy user_settings switches are superseded by notification_preferences.
create or replace function public.filter_notification() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.actor_id is not null and new.actor_id = new.recipient_id then return null; end if;
  if new.actor_id is not null and exists(select 1 from public.blocks b where
    (b.blocker_id=new.recipient_id and b.blocked_id=new.actor_id) or
    (b.blocker_id=new.actor_id and b.blocked_id=new.recipient_id)) then return null; end if;
  return new;
end;
$$;

-- Keep notifications available through Realtime. RLS restricts rows to their recipient.
do $$
begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
alter table public.notifications replica identity full;
grant select, update, delete on public.notifications to authenticated;

commit;
notify pgrst, 'reload schema';
