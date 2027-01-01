begin;

-- Profiles are visible to signed-in users through the RLS policy below.
-- Do not allow anonymous clients to enumerate the member directory.
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, username, biography, website, avatar_url) on table public.profiles to authenticated;
drop policy if exists "Profiles are public" on public.profiles;
drop policy if exists hide_blocked on public.profiles;
create policy profiles_visible_to_members
  on public.profiles for select to authenticated
  using ((select auth.uid()) is not null and not public.hidden_from_me(id));

-- A block is reciprocal for discovery, profiles, and social content.
create or replace function public.hidden_from_me(owner uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.blocks b
    where (b.blocker_id = owner and b.blocked_id = (select auth.uid()))
       or (b.blocker_id = (select auth.uid()) and b.blocked_id = owner)
  );
$$;
revoke all on function public.hidden_from_me(uuid) from public, anon;
grant execute on function public.hidden_from_me(uuid) to authenticated, service_role;

-- Search runs with the function owner's privileges because auth.users is not
-- exposed to client roles. Only safe, public profile fields are returned.
drop function if exists public.search_profiles(text, integer);
create function public.search_profiles(p_query text, p_limit integer default 20)
returns table (
  id uuid,
  username text,
  full_name text,
  biography text,
  avatar_url text,
  website text
)
language sql
stable
security definer
set search_path = ''
as $$
  with requester as (
    select (select auth.uid()) as uid
  ),
  q as (
    select lower(ltrim(trim(coalesce(p_query, '')), '@')) as term
  )
  select p.id, p.username, p.full_name, p.biography, p.avatar_url, p.website
  from public.profiles p
  join auth.users u on u.id = p.id
  cross join q
  cross join requester r
  where r.uid is not null
    and u.email_confirmed_at is not null
    and p.account_status = 'active'
    and (q.term <> '' or p.id is distinct from r.uid)
    and not public.hidden_from_me(p.id)
    and not exists (
      select 1
      from regexp_split_to_table(q.term, '\s+') as word
      where word <> ''
        and strpos(lower(p.username), word) = 0
        and strpos(lower(p.full_name), word) = 0
    )
  order by
    (lower(p.username) = q.term) desc,
    (q.term <> '' and strpos(lower(p.username), q.term) = 1) desc,
    (q.term <> '' and strpos(lower(p.full_name), q.term) = 1) desc,
    (select count(*) from public.follows f where f.following_id = p.id) desc,
    p.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
revoke all on function public.search_profiles(text, integer) from public, anon;
grant execute on function public.search_profiles(text, integer) to authenticated, service_role;

-- Restore missing settings columns used by the deployed frontend and messaging
-- privacy controls. Existing profile details and settings are preserved.
alter table public.user_settings
  add column if not exists private_account boolean not null default false,
  add column if not exists show_activity_status boolean not null default true,
  add column if not exists allow_comments text not null default 'everyone',
  add column if not exists allow_tags text not null default 'everyone',
  add column if not exists hidden_words text[] not null default '{}',
  add column if not exists autoplay_videos boolean not null default true,
  add column if not exists data_saver boolean not null default false,
  add column if not exists theme text not null default 'dark',
  add column if not exists language text not null default 'English',
  add column if not exists reduce_motion boolean not null default false,
  add column if not exists high_contrast boolean not null default false,
  add column if not exists text_scale text not null default 'normal',
  add column if not exists accent_color text not null default 'orange',
  add column if not exists feed_width text not null default 'standard';

alter table public.user_settings
  drop constraint if exists user_settings_allow_comments_check,
  drop constraint if exists user_settings_allow_tags_check,
  drop constraint if exists user_settings_theme_check,
  drop constraint if exists user_settings_text_scale_check;
alter table public.user_settings
  add constraint user_settings_allow_comments_check check (allow_comments in ('everyone','following','mutual','none')),
  add constraint user_settings_allow_tags_check check (allow_tags in ('everyone','following','mutual','none')),
  add constraint user_settings_theme_check check (theme in ('dark','light','system')),
  add constraint user_settings_text_scale_check check (text_scale in ('small','normal','large','largest'));

revoke all on table public.user_settings from anon, authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;

-- Minimum necessary table privileges for the signed-in social platform.
revoke all on table public.follows from anon, authenticated;
grant select, insert, delete on table public.follows to authenticated;

revoke all on table public.posts from anon, authenticated;
grant select, insert, update, delete on table public.posts to authenticated;

revoke all on table public.likes from anon, authenticated;
grant select, insert, delete on table public.likes to authenticated;

revoke all on table public.comments from anon, authenticated;
grant select, insert, update, delete on table public.comments to authenticated;

revoke all on table public.comment_likes from anon, authenticated;
grant select, insert, delete on table public.comment_likes to authenticated;

revoke all on table public.replies from anon, authenticated;
grant select, insert, update, delete on table public.replies to authenticated;

revoke all on table public.saved_posts from anon, authenticated;
grant select, insert, delete on table public.saved_posts to authenticated;

revoke all on table public.notifications from anon, authenticated;
grant select, update, delete on table public.notifications to authenticated;

revoke all on table public.stories from anon, authenticated;
grant select, insert, delete on table public.stories to authenticated;

-- Keep chat access participant-scoped. Column grants match the fields used by
-- ChatPage; message receipts are updated by the protected RPC functions.
revoke all on table public.conversations from anon, authenticated;
grant select on table public.conversations to authenticated;
grant insert (user1_id, user2_id) on table public.conversations to authenticated;

revoke all on table public.messages from anon, authenticated;
grant select on table public.messages to authenticated;
grant insert (id, conversation_id, sender_id, content, reply_to_id, message_type,
              media_url, attachment_name, mime_type, file_size)
  on table public.messages to authenticated;
grant update (content, is_deleted) on table public.messages to authenticated;

revoke all on table public.message_reactions from anon, authenticated;
grant select, insert, delete on table public.message_reactions to authenticated;

-- chat_inbox remains SECURITY INVOKER: the grants above plus RLS govern the
-- conversations/messages it returns. Never turn this RPC into a bypass.
alter function public.chat_inbox() security invoker;
revoke all on function public.chat_inbox() from public, anon;
grant execute on function public.chat_inbox() to authenticated, service_role;

-- Restore 20 follow actions per rolling 24-hour period, matching the UI.
create or replace function public.enforce_rolling_follow_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent_count integer;
begin
  if new.follower_id = new.following_id then
    raise exception using errcode = '23514', message = 'cannot_follow_self';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.follower_id::text, 781923));
  insert into public.follow_action_events (follower_id, following_id)
  values (new.follower_id, new.following_id);

  select count(*) into recent_count
  from public.follow_action_events
  where follower_id = new.follower_id
    and created_at > now() - interval '24 hours';

  if recent_count > 20 then
    raise exception using
      errcode = 'P0001',
      message = 'DAILY_FOLLOW_LIMIT_EXCEEDED',
      detail = 'You have reached the daily limit of 20 follows. Please try again tomorrow.';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_rolling_follow_limit() from public, anon, authenticated;

-- Every successful follow creates a shared inbox conversation record. RLS
-- and can_message still decide whether either participant may send messages.
create or replace function public.ensure_chat_after_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversations (user1_id, user2_id)
  values (new.follower_id, new.following_id)
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.ensure_chat_after_follow() from public, anon, authenticated;
drop trigger if exists follows_ensure_chat on public.follows;
create trigger follows_ensure_chat
  after insert on public.follows
  for each row execute function public.ensure_chat_after_follow();

-- Optional settings screens rely on these owner-only tables.
create table if not exists public.muted_accounts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  muted_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, muted_user_id),
  check (user_id <> muted_user_id)
);
create table if not exists public.restricted_accounts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  restricted_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, restricted_user_id),
  check (user_id <> restricted_user_id)
);
alter table public.muted_accounts enable row level security;
alter table public.restricted_accounts enable row level security;
drop policy if exists muted_accounts_owner on public.muted_accounts;
create policy muted_accounts_owner on public.muted_accounts for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists restricted_accounts_owner on public.restricted_accounts;
create policy restricted_accounts_owner on public.restricted_accounts for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on table public.muted_accounts, public.restricted_accounts from anon, authenticated;
grant select, insert, delete on public.muted_accounts, public.restricted_accounts to authenticated;

commit;
notify pgrst, 'reload schema';
