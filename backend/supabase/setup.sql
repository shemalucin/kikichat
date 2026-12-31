-- All migrations in order, for running once in the Supabase SQL Editor. Generated from migrations/.

-- ===== 20261225000000_init_social_platform.sql =====
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  full_name text not null default '',
  biography text default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint username_format check (username ~ '^[a-zA-Z0-9_.]{3,30}$')
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  caption text not null default '',
  media_url text,
  media_type text not null check (media_type in ('image','video','link')),
  thumbnail_url text,
  external_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.comment_likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  comment_id uuid not null references public.comments(id) on delete cascade,
  primary key (user_id, comment_id)
);

create table if not exists public.replies (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.comments(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint no_self_follow check (follower_id <> following_id)
);

create table if not exists public.saved_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  post_id uuid references public.posts(id) on delete cascade,
  type text not null check (type in ('like','comment','follow','reply')),
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists posts_created_idx on public.posts(created_at desc);
create index if not exists comments_post_idx on public.comments(post_id, created_at);
create index if not exists follows_following_idx on public.follows(following_id);
create index if not exists notifications_recipient_idx on public.notifications(recipient_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.comment_likes enable row level security;
alter table public.replies enable row level security;
alter table public.follows enable row level security;
alter table public.saved_posts enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "Profiles are public" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
drop policy if exists "Posts are public" on public.posts;
drop policy if exists "Users create posts" on public.posts;
drop policy if exists "Users update own posts" on public.posts;
drop policy if exists "Users delete own posts" on public.posts;
drop policy if exists "Likes are public" on public.likes;
drop policy if exists "Users create likes" on public.likes;
drop policy if exists "Users delete own likes" on public.likes;
drop policy if exists "Comments are public" on public.comments;
drop policy if exists "Users create comments" on public.comments;
drop policy if exists "Users update own comments" on public.comments;
drop policy if exists "Users delete own comments" on public.comments;
drop policy if exists "Comment likes are public" on public.comment_likes;
drop policy if exists "Users create comment likes" on public.comment_likes;
drop policy if exists "Users delete own comment likes" on public.comment_likes;
drop policy if exists "Replies are public" on public.replies;
drop policy if exists "Users create replies" on public.replies;
drop policy if exists "Users update own replies" on public.replies;
drop policy if exists "Users delete own replies" on public.replies;
drop policy if exists "Follows are public" on public.follows;
drop policy if exists "Users follow" on public.follows;
drop policy if exists "Users unfollow" on public.follows;
drop policy if exists "Saved posts belong to owner" on public.saved_posts;
drop policy if exists "Users save posts" on public.saved_posts;
drop policy if exists "Users unsave posts" on public.saved_posts;
drop policy if exists "Users read own notifications" on public.notifications;
drop policy if exists "Users update own notifications" on public.notifications;

create policy "Profiles are public" on public.profiles for select using (true);
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "Posts are public" on public.posts for select using (true);
create policy "Users create posts" on public.posts for insert with check (auth.uid() = user_id);
create policy "Users update own posts" on public.posts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own posts" on public.posts for delete using (auth.uid() = user_id);

create policy "Likes are public" on public.likes for select using (true);
create policy "Users create likes" on public.likes for insert with check (auth.uid() = user_id);
create policy "Users delete own likes" on public.likes for delete using (auth.uid() = user_id);

create policy "Comments are public" on public.comments for select using (true);
create policy "Users create comments" on public.comments for insert with check (auth.uid() = user_id);
create policy "Users update own comments" on public.comments for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own comments" on public.comments for delete using (auth.uid() = user_id);

create policy "Comment likes are public" on public.comment_likes for select using (true);
create policy "Users create comment likes" on public.comment_likes for insert with check (auth.uid() = user_id);
create policy "Users delete own comment likes" on public.comment_likes for delete using (auth.uid() = user_id);

create policy "Replies are public" on public.replies for select using (true);
create policy "Users create replies" on public.replies for insert with check (auth.uid() = user_id);
create policy "Users update own replies" on public.replies for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own replies" on public.replies for delete using (auth.uid() = user_id);

create policy "Follows are public" on public.follows for select using (true);
create policy "Users follow" on public.follows for insert with check (auth.uid() = follower_id);
create policy "Users unfollow" on public.follows for delete using (auth.uid() = follower_id);

create policy "Saved posts belong to owner" on public.saved_posts for select using (auth.uid() = user_id);
create policy "Users save posts" on public.saved_posts for insert with check (auth.uid() = user_id);
create policy "Users unsave posts" on public.saved_posts for delete using (auth.uid() = user_id);

create policy "Users read own notifications" on public.notifications for select using (auth.uid() = recipient_id);
create policy "Users update own notifications" on public.notifications for update using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  base_username text;
  final_username text;
begin
  base_username := lower(coalesce(new.raw_user_meta_data->>'username',
    split_part(coalesce(new.email, 'user'), '@', 1)));
  base_username := regexp_replace(base_username, '[^a-zA-Z0-9_.]', '', 'g');
  if length(base_username) < 3 then
    base_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  final_username := left(base_username, 30);
  if exists (select 1 from public.profiles where username = final_username) then
    final_username := left(base_username, 21) || '_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  insert into public.profiles (id, username, full_name, avatar_url)
  values (
    new.id,
    final_username,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('post-media', 'post-media', true, 104857600, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']),
  ('avatars', 'avatars', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public;

drop policy if exists "Public post media" on storage.objects;
drop policy if exists "Users upload post media" on storage.objects;
drop policy if exists "Users update post media" on storage.objects;
drop policy if exists "Users delete post media" on storage.objects;
drop policy if exists "Public avatars" on storage.objects;
drop policy if exists "Users upload avatars" on storage.objects;
drop policy if exists "Users update avatars" on storage.objects;
drop policy if exists "Users delete avatars" on storage.objects;

create policy "Public post media" on storage.objects for select using (bucket_id = 'post-media');
create policy "Users upload post media" on storage.objects for insert with check (bucket_id = 'post-media' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users update post media" on storage.objects for update using (bucket_id = 'post-media' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users delete post media" on storage.objects for delete using (bucket_id = 'post-media' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "Public avatars" on storage.objects for select using (bucket_id = 'avatars');
create policy "Users upload avatars" on storage.objects for insert with check (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users update avatars" on storage.objects for update using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users delete avatars" on storage.objects for delete using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on table
  public.posts, public.likes, public.comments, public.comment_likes,
  public.replies, public.follows, public.saved_posts, public.notifications
to authenticated;
grant update on table public.profiles to authenticated;
grant insert on table public.profiles to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['posts','likes','comments','replies','follows','notifications']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;


-- ===== 20261225010000_auth_upgrade.sql =====
-- Auth upgrade. Run AFTER 20261225000000_init_social_platform.sql.
-- Additive only: no table is created, dropped or emptied. Safe to run more than once.

-- 1. Usernames are unique regardless of letter case.
do $$
begin
  if exists (select 1 from public.profiles group by lower(username) having count(*) > 1) then
    raise warning 'Some usernames differ only by letter case. Rename them, then run this file again.';
  else
    create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));
  end if;
end;
$$;

-- 2. Lets the backend (and nobody else) check whether an email is already registered.
create or replace function public.auth_email_exists(check_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users where lower(email) = lower(check_email));
$$;

revoke all on function public.auth_email_exists(text) from public, anon, authenticated;
grant execute on function public.auth_email_exists(text) to service_role;

-- 3. The backend needs to read and update profiles with the secret key.
grant usage on schema public to service_role;
grant select, update on table public.profiles to service_role;

-- 4. Give a profile to any account created before the sign-up trigger existed.
insert into public.profiles (id, username, full_name)
select
  u.id,
  'user_' || substr(replace(u.id::text, '-', ''), 1, 20),
  coalesce(u.raw_user_meta_data->>'full_name', '')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;

notify pgrst, 'reload schema';


-- ===== 20261225020000_email_otp.sql =====
-- Server-only OTP challenge storage for Brevo-delivered signup verification.
create table if not exists public.email_otp_challenges (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  verified_at timestamptz,
  last_sent_at timestamptz not null default now(),
  send_window_started_at timestamptz not null default now(),
  send_count smallint not null default 1 check (send_count between 1 and 5),
  created_at timestamptz not null default now()
);

create unique index if not exists email_otp_challenges_email_idx
  on public.email_otp_challenges (lower(email));

alter table public.email_otp_challenges enable row level security;
revoke all on table public.email_otp_challenges from public, anon, authenticated;
grant select, insert, update, delete on table public.email_otp_challenges to service_role;

create or replace function public.store_email_otp_challenge(
  p_user_id uuid,
  p_email text,
  p_code_hash text,
  p_expires_at timestamptz,
  p_cooldown_seconds integer default 60
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_row public.email_otp_challenges%rowtype;
  next_window timestamptz;
  next_count smallint;
begin
  perform pg_advisory_xact_lock(hashtext(p_user_id::text));
  select * into current_row
  from public.email_otp_challenges
  where user_id = p_user_id
  for update;

  if found then
    if current_row.last_sent_at > now() - make_interval(secs => greatest(p_cooldown_seconds, 1)) then
      return 'cooldown';
    end if;
    if current_row.send_window_started_at > now() - interval '1 hour'
       and current_row.send_count >= 5 then
      return 'rate_limited';
    end if;
    if current_row.send_window_started_at <= now() - interval '1 hour' then
      next_window := now();
      next_count := 1;
    else
      next_window := current_row.send_window_started_at;
      next_count := current_row.send_count + 1;
    end if;
    update public.email_otp_challenges
    set email = lower(p_email),
        code_hash = p_code_hash,
        expires_at = p_expires_at,
        attempts = 0,
        verified_at = null,
        last_sent_at = now(),
        send_window_started_at = next_window,
        send_count = next_count
    where user_id = p_user_id;
  else
    insert into public.email_otp_challenges (user_id, email, code_hash, expires_at)
    values (p_user_id, lower(p_email), p_code_hash, p_expires_at);
  end if;
  return 'sent';
end;
$$;

create or replace function public.consume_email_otp_challenge(
  p_email text,
  p_code_hash text
)
returns table (status text, user_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  challenge public.email_otp_challenges%rowtype;
begin
  select * into challenge
  from public.email_otp_challenges c
  where lower(c.email) = lower(trim(p_email))
  for update;

  if not found then
    return query select 'invalid'::text, null::uuid;
    return;
  end if;
  if challenge.verified_at is not null then
    return query select 'already_verified'::text, challenge.user_id;
    return;
  end if;
  if challenge.expires_at <= now() then
    return query select 'expired'::text, challenge.user_id;
    return;
  end if;
  if challenge.attempts >= 5 then
    return query select 'locked'::text, challenge.user_id;
    return;
  end if;
  if challenge.code_hash <> p_code_hash then
    update public.email_otp_challenges
    set attempts = attempts + 1
    where user_id = challenge.user_id;
    if challenge.attempts + 1 >= 5 then
      return query select 'locked'::text, challenge.user_id;
    else
      return query select 'invalid'::text, challenge.user_id;
    end if;
    return;
  end if;

  update public.email_otp_challenges
  set verified_at = now()
  where user_id = challenge.user_id;
  return query select 'verified'::text, challenge.user_id;
end;
$$;

create or replace function public.find_pending_email_otp_user(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id
  from auth.users
  where lower(email) = lower(trim(p_email))
    and email_confirmed_at is null
  limit 1;
$$;

create or replace function public.clear_email_otp_challenge(
  p_user_id uuid,
  p_code_hash text
)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.email_otp_challenges
  where user_id = p_user_id
    and (p_code_hash is null or code_hash = p_code_hash);
$$;

revoke all on function public.store_email_otp_challenge(uuid, text, text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.consume_email_otp_challenge(text, text) from public, anon, authenticated;
revoke all on function public.find_pending_email_otp_user(text) from public, anon, authenticated;
revoke all on function public.clear_email_otp_challenge(uuid, text) from public, anon, authenticated;
grant execute on function public.store_email_otp_challenge(uuid, text, text, timestamptz, integer) to service_role;
grant execute on function public.consume_email_otp_challenge(text, text) to service_role;
grant execute on function public.find_pending_email_otp_user(text) to service_role;
grant execute on function public.clear_email_otp_challenge(uuid, text) to service_role;

notify pgrst, 'reload schema';


-- ===== 20261225030000_otp_resend_allowance.sql =====
-- Raise resend capacity while keeping the per-code attempt lockout and cooldown.
alter table public.email_otp_challenges
  drop constraint if exists email_otp_challenges_send_count_check;

alter table public.email_otp_challenges
  add constraint email_otp_challenges_send_count_check
  check (send_count between 1 and 8);

create or replace function public.store_email_otp_challenge(
  p_user_id uuid,
  p_email text,
  p_code_hash text,
  p_expires_at timestamptz,
  p_cooldown_seconds integer default 60
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_row public.email_otp_challenges%rowtype;
  next_window timestamptz;
  next_count smallint;
begin
  perform pg_advisory_xact_lock(hashtext(p_user_id::text));
  select * into current_row
  from public.email_otp_challenges
  where user_id = p_user_id
  for update;

  if found then
    if current_row.last_sent_at > now() - make_interval(secs => greatest(p_cooldown_seconds, 1)) then
      return 'cooldown';
    end if;
    if current_row.send_window_started_at > now() - interval '1 hour'
       and current_row.send_count >= 8 then
      return 'rate_limited';
    end if;
    if current_row.send_window_started_at <= now() - interval '1 hour' then
      next_window := now();
      next_count := 1;
    else
      next_window := current_row.send_window_started_at;
      next_count := current_row.send_count + 1;
    end if;
    update public.email_otp_challenges
    set email = lower(p_email),
        code_hash = p_code_hash,
        expires_at = p_expires_at,
        attempts = 0,
        verified_at = null,
        last_sent_at = now(),
        send_window_started_at = next_window,
        send_count = next_count
    where user_id = p_user_id;
  else
    insert into public.email_otp_challenges (user_id, email, code_hash, expires_at)
    values (p_user_id, lower(p_email), p_code_hash, p_expires_at);
  end if;
  return 'sent';
end;
$$;

create or replace function public.otp_resend_allowance_ready()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select true;
$$;

revoke all on function public.store_email_otp_challenge(uuid, text, text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.otp_resend_allowance_ready() from public, anon, authenticated;
grant execute on function public.store_email_otp_challenge(uuid, text, text, timestamptz, integer) to service_role;
grant execute on function public.otp_resend_allowance_ready() to service_role;

notify pgrst, 'reload schema';


-- ===== 20261226000000_search_trending.sql =====
-- Search, Trending Now, view counting and notifications.
-- Run AFTER 20261225010000_auth_upgrade.sql.
-- Additive only: no existing table or row is changed, dropped or emptied. Safe to run more than once.

-- 1. One view per signed-in person per post, so refreshing cannot inflate a ranking.
create table if not exists public.post_views (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.post_views enable row level security;
-- No policies: rows are written and counted only through the functions below.
revoke all on table public.post_views from public, anon, authenticated;

create index if not exists likes_post_idx on public.likes(post_id);
create index if not exists replies_post_idx on public.replies(post_id);
create index if not exists posts_user_idx on public.posts(user_id, created_at desc);

create or replace function public.record_view(p_post_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.post_views (post_id, user_id)
  select p.id, auth.uid() from public.posts p
  where p.id = p_post_id and auth.uid() is not null and p.user_id <> auth.uid()
  on conflict do nothing;
$$;

-- 2. People search. Accounts that never verified their email are left out.
--    Every word typed must appear in the username or the full name. An empty search lists popular members.
create or replace function public.search_profiles(p_query text, p_limit int default 20)
returns setof public.profiles
language sql stable security definer set search_path = '' as $$
  with q as (select lower(ltrim(trim(coalesce(p_query, '')), '@')) as term)
  select p.*
  from public.profiles p
  join auth.users u on u.id = p.id
  cross join q
  where u.email_confirmed_at is not null
    and (q.term <> '' or p.id is distinct from auth.uid())
    and not exists (
      select 1 from regexp_split_to_table(q.term, '\s+') as word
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
  limit least(greatest(p_limit, 1), 50);
$$;

-- 3. Trending ranking.
--    points = 1 + views + 3 x likes + 4 x people who commented + interactions in the last 48 hours
--    score  = points / (age in days + 1) ^ 0.8
--    The author's own views, likes and comments never count.
create or replace function public.trending_posts(p_limit int default 5, p_videos_only boolean default false)
returns table (post_id uuid, views bigint, likes bigint, comments bigint, score double precision)
language sql stable security definer set search_path = '' as $$
  with activity as (
    select v.post_id, v.user_id, 'view' as kind, v.created_at from public.post_views v
    union all
    select l.post_id, l.user_id, 'like', l.created_at from public.likes l
    union all
    select c.post_id, c.user_id, 'comment', c.created_at from public.comments c
    union all
    select r.post_id, r.user_id, 'comment', r.created_at from public.replies r
  ),
  totals as (
    select p.id, p.created_at,
      count(distinct a.user_id) filter (where a.kind = 'view') as views,
      count(distinct a.user_id) filter (where a.kind = 'like') as likes,
      count(distinct a.user_id) filter (where a.kind = 'comment') as commenters,
      count(distinct (a.user_id, a.kind)) filter (where a.created_at > now() - interval '48 hours') as recent
    from public.posts p
    left join activity a on a.post_id = p.id and a.user_id <> p.user_id
    where (p.media_url is not null or p.external_url is not null)
      and (not p_videos_only
        or (p.media_type = 'video' and p.media_url is not null)
        or (p.media_type = 'link' and p.external_url ~* '(youtube\.com|youtu\.be|vimeo\.com|\.(mp4|webm)(\?|$))'))
    group by p.id, p.created_at
  )
  select t.id, t.views, t.likes, t.commenters,
    (1 + t.views + 3 * t.likes + 4 * t.commenters + t.recent)
      / power(greatest(extract(epoch from now() - t.created_at), 0) / 86400 + 1, 0.8)
  from totals t
  order by 5 desc, t.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.record_view(uuid) from public, anon;
revoke all on function public.search_profiles(text, int) from public, anon;
revoke all on function public.trending_posts(int, boolean) from public, anon;
grant execute on function public.record_view(uuid) to authenticated;
grant execute on function public.search_profiles(text, int) to authenticated;
grant execute on function public.trending_posts(int, boolean) to authenticated;

-- 4. Notifications. The table existed but nothing ever wrote to it.
create or replace function public.create_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  actor uuid;
  post uuid;
  kind text;
begin
  if tg_table_name = 'follows' then
    target := new.following_id; actor := new.follower_id; kind := 'follow';
  else
    actor := new.user_id; post := new.post_id;
    if tg_table_name = 'replies' then
      select c.user_id into target from public.comments c where c.id = new.comment_id;
      kind := 'reply';
    else
      select p.user_id into target from public.posts p where p.id = new.post_id;
      kind := case tg_table_name when 'likes' then 'like' else 'comment' end;
    end if;
  end if;
  if target is null or target = actor then return new; end if;
  -- Liking or following again replaces the old notice instead of piling up.
  if kind in ('like', 'follow') then
    delete from public.notifications n
    where n.recipient_id = target and n.actor_id = actor and n.type = kind and n.post_id is not distinct from post;
  end if;
  insert into public.notifications (recipient_id, actor_id, post_id, type) values (target, actor, post, kind);
  return new;
end;
$$;

drop trigger if exists notify_like on public.likes;
drop trigger if exists notify_comment on public.comments;
drop trigger if exists notify_reply on public.replies;
drop trigger if exists notify_follow on public.follows;
create trigger notify_like after insert on public.likes for each row execute function public.create_notification();
create trigger notify_comment after insert on public.comments for each row execute function public.create_notification();
create trigger notify_reply after insert on public.replies for each row execute function public.create_notification();
create trigger notify_follow after insert on public.follows for each row execute function public.create_notification();

notify pgrst, 'reload schema';


-- ===== 20261227000000_profile_website.sql =====
-- Run after the earlier migrations. Additive only; safe to run again.
alter table public.profiles add column if not exists website text not null default '';
alter table public.profiles drop constraint if exists profiles_website_format;
alter table public.profiles add constraint profiles_website_format check (website = '' or website ~* '^https?://');
notify pgrst, 'reload schema';


-- ===== 20261228000000_chat.sql =====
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


-- ===== 20261228000100_chat_core.sql =====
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


-- ===== 20261229000000_performance.sql =====
create index if not exists posts_user_recent on public.posts (user_id, created_at desc);
create index if not exists likes_post on public.likes (post_id);
create index if not exists likes_user_recent on public.likes (user_id, created_at desc);
create index if not exists comments_post on public.comments (post_id, created_at);
create index if not exists replies_post on public.replies (post_id);
create index if not exists saved_posts_post on public.saved_posts (post_id);
create index if not exists saved_posts_user_recent on public.saved_posts (user_id, created_at desc);
create index if not exists notifications_unread on public.notifications (recipient_id) where not read;
create index if not exists messages_sender_recent on public.messages (sender_id, created_at desc);

drop policy if exists nt_update_own on public.notifications;
create policy nt_update_own on public.notifications for update using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);
drop policy if exists nt_delete_own on public.notifications;
create policy nt_delete_own on public.notifications for delete using (auth.uid() = recipient_id);


-- ===== 20261230000000_settings.sql =====
-- Private per-user data. Birth date and phone stay out of the public profiles table.
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  date_of_birth date check (date_of_birth <= current_date - interval '13 years'),
  region text, phone text,
  onboarded boolean not null default false,
  who_can_message text not null default 'mutual' check (who_can_message in ('mutual','following','everyone','none')),
  read_receipts boolean not null default true,
  notify_follows boolean not null default true,
  notify_likes boolean not null default true,
  notify_comments boolean not null default true
);
-- An older user_settings table may already exist: add whatever it is missing.
do $upgrade$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_settings' and column_name = 'onboarded') then
    alter table public.user_settings add column onboarded boolean not null default false;
    update public.user_settings set onboarded = true;
  end if;
end $upgrade$;
alter table public.user_settings
  add column if not exists date_of_birth date check (date_of_birth <= current_date - interval '13 years'),
  add column if not exists region text,
  add column if not exists phone text,
  add column if not exists who_can_message text not null default 'mutual' check (who_can_message in ('mutual','following','everyone','none')),
  add column if not exists read_receipts boolean not null default true,
  add column if not exists notify_follows boolean not null default true,
  add column if not exists notify_likes boolean not null default true,
  add column if not exists notify_comments boolean not null default true;
create unique index if not exists user_settings_user_id_key on public.user_settings (user_id);
insert into public.user_settings (user_id, onboarded) select id, true from public.profiles on conflict do nothing;
create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  primary key (blocker_id, blocked_id), check (blocker_id <> blocked_id)
);
alter table public.user_settings enable row level security;
alter table public.blocks enable row level security;
drop policy if exists own_settings on public.user_settings;
create policy own_settings on public.user_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists own_blocks on public.blocks;
create policy own_blocks on public.blocks for all using (auth.uid() = blocker_id) with check (auth.uid() = blocker_id);

create or replace function can_message(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() in (a,b)
    and not exists(select 1 from blocks where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a))
    and case coalesce((select who_can_message from user_settings where user_id = case when a=auth.uid() then b else a end),'mutual')
      when 'everyone' then true
      when 'none' then false
      when 'following' then exists(select 1 from follows where following_id=auth.uid() and follower_id = case when a=auth.uid() then b else a end)
      else is_mutual(a,b) end $$;
create or replace function chat_open(c uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from conversations where id=c and auth.uid() in (user1_id,user2_id) and can_message(user1_id,user2_id)) $$;
drop policy if exists chat_create on conversations;
create policy chat_create on conversations for insert with check (can_message(user1_id,user2_id));
create or replace function mark_messages(c uuid, seen boolean) returns void language sql security definer set search_path = public as $$
  update messages set delivered_at=coalesce(delivered_at,now()),
    read_at=case when seen and coalesce((select read_receipts from user_settings where user_id=auth.uid()),true) then coalesce(read_at,now()) else read_at end
  where conversation_id=c and chat_member(c) and sender_id<>auth.uid() $$;

create or replace function filter_notification() returns trigger language plpgsql security definer set search_path = public as $$
declare s user_settings;
begin
  select * into s from user_settings where user_id = new.recipient_id;
  if (new.type='follow' and not s.notify_follows) or (new.type='like' and not s.notify_likes)
     or (new.type in ('comment','reply') and not s.notify_comments)
     or exists(select 1 from blocks where blocker_id=new.recipient_id and blocked_id=new.actor_id) then return null; end if;
  return new;
end $$;
drop trigger if exists filter_notification on notifications;
create trigger filter_notification before insert on notifications for each row execute function filter_notification();

create or replace function delete_my_account() returns void language sql security definer set search_path = public as $$
  delete from auth.users where id = auth.uid() $$;
revoke execute on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;


-- ===== 20261231000000_text_posts.sql =====
alter table public.posts drop constraint if exists posts_media_type_check;
alter table public.posts add constraint posts_media_type_check check (media_type in ('image','video','link','text'));
alter table public.posts drop constraint if exists posts_text_length;
alter table public.posts add constraint posts_text_length check (media_type <> 'text' or length(trim(caption)) between 1 and 2000);


-- ===== 20270101000000_username_rules.sql =====
-- Applies to new names and changes, so existing accounts keep working.
create or replace function public.check_username() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.username is not distinct from old.username then return new; end if;
  new.username := lower(new.username);
  if tg_op = 'UPDATE' and new.username !~ '^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]{3,30}$' then
    raise exception 'Invalid username' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext(new.username));
  if exists(select 1 from profiles where lower(username) = new.username and id <> new.id) then
    raise exception 'Username taken' using errcode = '23505';
  end if;
  return new;
end $$;
drop trigger if exists check_username on public.profiles;
create trigger check_username before insert or update of username on public.profiles for each row execute function public.check_username();


-- ===== 20270102000000_blocking.sql =====
-- True when this owner has blocked the signed-in person.
create or replace function public.hidden_from_me(owner uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from blocks where blocker_id = owner and blocked_id = auth.uid()) $$;

-- Restrictive policies apply on top of every existing read policy.
do $$
declare item text[];
begin
  foreach item slice 1 in array array[
    ['profiles','not hidden_from_me(id)'], ['posts','not hidden_from_me(user_id)'],
    ['likes','not hidden_from_me(user_id)'], ['comments','not hidden_from_me(user_id)'],
    ['replies','not hidden_from_me(user_id)'], ['follows','not hidden_from_me(follower_id) and not hidden_from_me(following_id)']]
  loop
    execute format('drop policy if exists hide_blocked on public.%I', item[1]);
    execute format('create policy hide_blocked on public.%I as restrictive for select using (auth.uid() is not null and %s)', item[1], item[2]);
  end loop;
  -- No liking or replying on a post you can no longer see.
  foreach item slice 1 in array array[['likes'],['comments'],['replies']] loop
    execute format('drop policy if exists visible_post_only on public.%I', item[1]);
    execute format('create policy visible_post_only on public.%I as restrictive for insert with check (exists(select 1 from public.posts p where p.id = post_id))', item[1]);
  end loop;
end $$;
drop policy if exists no_follow_blocked on public.follows;
create policy no_follow_blocked on public.follows as restrictive for insert with check (not hidden_from_me(following_id));

-- Search must obey the policies above.
alter function public.search_profiles(text, int) security invoker;

create or replace function public.unfollow_on_block() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from follows where (follower_id = new.blocker_id and following_id = new.blocked_id)
    or (follower_id = new.blocked_id and following_id = new.blocker_id);
  return new;
end $$;
drop trigger if exists unfollow_on_block on public.blocks;
create trigger unfollow_on_block after insert on public.blocks for each row execute function public.unfollow_on_block();


-- ===== 20270103000000_multi_image_posts.sql =====
-- Add support for multiple images per post
create table if not exists public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  media_url text not null,
  media_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists post_media_post_idx on public.post_media(post_id, media_order);

alter table public.post_media enable row level security;

drop policy if exists "Post media are public" on public.post_media;
drop policy if exists "Users create post media" on public.post_media;

create policy "Post media are public" on public.post_media for select using (true);
create policy "Users create post media" on public.post_media for insert with check (
  auth.uid() = (select user_id from public.posts where id = post_id)
);

-- Add media_urls array column to posts for easier querying
alter table public.posts add column if not exists media_urls text[];


-- ===== 20270104000000_post_audio.sql =====
alter table public.posts
  add column if not exists audio_track_id text,
  add column if not exists audio_title text,
  add column if not exists audio_artist text,
  add column if not exists audio_artwork_url text,
  add column if not exists audio_stream_url text,
  add column if not exists audio_clip_start_time numeric,
  add column if not exists audio_clip_duration smallint;

alter table public.posts drop constraint if exists posts_audio_metadata_check;
alter table public.posts add constraint posts_audio_metadata_check check (
  (
    audio_track_id is null
    and audio_title is null
    and audio_artist is null
    and audio_artwork_url is null
    and audio_stream_url is null
    and audio_clip_start_time is null
    and audio_clip_duration is null
  )
  or (
    audio_track_id is not null
    and audio_title is not null
    and audio_artist is not null
    and audio_stream_url is not null
    and audio_clip_start_time is not null
    and audio_clip_start_time >= 0
    and audio_clip_duration = 15
  )
);

notify pgrst, 'reload schema';


-- ===== 20270105000000_follow_chat.sql =====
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


-- ===== 20270106000000_stories.sql =====
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null default 'image' check (media_type in ('image','video','voice','text')),
  media_url text, caption text default '', background_style text default 'cyber_dark',
  music_data jsonb, sticker_data jsonb,
  audience text not null default 'followers' check (audience in ('followers','close_friends')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'));
create index if not exists stories_active_idx on public.stories (expires_at desc, user_id);
create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(), primary key (story_id, viewer_id));
create table if not exists public.story_interactions (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  interaction_type text not null check (interaction_type in ('poll_vote','qa_reply','reaction')),
  response_value text not null check (char_length(response_value) between 1 and 500),
  created_at timestamptz not null default now());
create unique index if not exists story_one_vote on public.story_interactions (story_id,user_id) where interaction_type='poll_vote';
create table if not exists public.close_friends (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade, primary key (user_id,friend_id));
create table if not exists public.story_reports (
  story_id uuid not null references public.stories(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade, primary key (story_id,reporter_id));

create or replace function public.can_see_story(owner uuid, aud text) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() = owner or (
    exists(select 1 from follows where follower_id=auth.uid() and following_id=owner)
    and not exists(select 1 from blocks where (blocker_id=owner and blocked_id=auth.uid()) or (blocker_id=auth.uid() and blocked_id=owner))
    and (aud='followers' or exists(select 1 from close_friends where user_id=owner and friend_id=auth.uid()))) $$;

alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.story_interactions enable row level security;
alter table public.close_friends enable row level security;
alter table public.story_reports enable row level security;
drop policy if exists stories_read on public.stories;
create policy stories_read on public.stories for select using (expires_at > now() and public.can_see_story(user_id,audience));
drop policy if exists stories_insert on public.stories;
create policy stories_insert on public.stories for insert with check (auth.uid()=user_id);
drop policy if exists stories_delete on public.stories;
create policy stories_delete on public.stories for delete using (auth.uid()=user_id);
drop policy if exists story_views_read on public.story_views;
create policy story_views_read on public.story_views for select using (auth.uid()=viewer_id or exists(select 1 from public.stories s where s.id=story_id and s.user_id=auth.uid()));
drop policy if exists story_views_insert on public.story_views;
create policy story_views_insert on public.story_views for insert with check (auth.uid()=viewer_id and exists(select 1 from public.stories s where s.id=story_id));
drop policy if exists story_interactions_read on public.story_interactions;
create policy story_interactions_read on public.story_interactions for select using (auth.uid()=user_id or exists(select 1 from public.stories s where s.id=story_id and s.user_id=auth.uid()));
drop policy if exists story_interactions_insert on public.story_interactions;
create policy story_interactions_insert on public.story_interactions for insert with check (auth.uid()=user_id and exists(select 1 from public.stories s where s.id=story_id));
drop policy if exists close_friends_own on public.close_friends;
create policy close_friends_own on public.close_friends for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
drop policy if exists story_reports_add on public.story_reports;
create policy story_reports_add on public.story_reports for insert with check (auth.uid()=reporter_id);

revoke insert, update on public.stories from anon, authenticated;
grant select, delete on public.stories to authenticated;
grant insert (user_id,media_type,media_url,caption,background_style,music_data,sticker_data,audience) on public.stories to authenticated;
grant select, insert on public.story_views, public.story_interactions to authenticated;
grant select, insert, delete on public.close_friends to authenticated;
grant insert on public.story_reports to authenticated;

create or replace function public.story_poll(story uuid) returns table(choice text, votes bigint) language sql stable security definer set search_path = public as $$
  select i.response_value, count(*) from story_interactions i join stories s on s.id=i.story_id
  where i.story_id=story and i.interaction_type='poll_vote' and s.expires_at>now() and can_see_story(s.user_id,s.audience) group by 1 $$;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('stories-media','stories-media',true,26214400,array['image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/webm','audio/ogg','audio/mp4'])
on conflict (id) do update set public=excluded.public, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists stories_media_own on storage.objects;
create policy stories_media_own on storage.objects for all to authenticated
  using (bucket_id='stories-media' and (storage.foldername(name))[1]=auth.uid()::text)
  with check (bucket_id='stories-media' and (storage.foldername(name))[1]=auth.uid()::text);
notify pgrst, 'reload schema';


-- ===== 20270108000000_story_likes_comments.sql =====
create table if not exists public.story_likes (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (story_id, user_id));
create table if not exists public.story_comments (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now());
create index if not exists story_comments_story_idx on public.story_comments (story_id, created_at);

create or replace function public.story_blocked(other uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from blocks where (blocker_id=other and blocked_id=auth.uid()) or (blocker_id=auth.uid() and blocked_id=other)) $$;

alter table public.story_likes enable row level security;
alter table public.story_comments enable row level security;

-- The subqueries on stories apply its own policy: expired or hidden stories match nothing.
drop policy if exists story_likes_read on public.story_likes;
create policy story_likes_read on public.story_likes for select using (
  auth.uid()=user_id or exists(select 1 from public.stories s where s.id=story_id and s.user_id=auth.uid()));
drop policy if exists story_likes_add on public.story_likes;
create policy story_likes_add on public.story_likes for insert with check (
  auth.uid()=user_id and exists(select 1 from public.stories s where s.id=story_id));
drop policy if exists story_likes_remove on public.story_likes;
create policy story_likes_remove on public.story_likes for delete using (auth.uid()=user_id);

drop policy if exists story_comments_read on public.story_comments;
create policy story_comments_read on public.story_comments for select using (
  exists(select 1 from public.stories s where s.id=story_id) and not public.story_blocked(user_id));
drop policy if exists story_comments_add on public.story_comments;
create policy story_comments_add on public.story_comments for insert with check (
  auth.uid()=user_id and exists(select 1 from public.stories s where s.id=story_id));
drop policy if exists story_comments_remove on public.story_comments;
create policy story_comments_remove on public.story_comments for delete using (
  auth.uid()=user_id or exists(select 1 from public.stories s where s.id=story_id and s.user_id=auth.uid()));

grant select, insert, delete on public.story_likes, public.story_comments to authenticated;
notify pgrst, 'reload schema';


-- ===== 20270109000000_spotlight.sql =====
-- Returns only ids and counts. Posts are then read through their own row security.
create or replace function public.spotlight_reels(p_sort text default 'all', p_source text default 'all', p_limit int default 24, p_offset int default 0)
returns table (post_id uuid, views bigint)
language sql stable security definer set search_path = '' as $$
  with reels as (
    select p.id, p.user_id, p.created_at,
      case when p.media_type = 'video' then 'upload'
           when p.external_url ~* '(youtube\.com|youtu\.be)' then 'youtube'
           when p.external_url ~* 'vimeo\.com' then 'vimeo'
           else 'link' end as source
    from public.posts p
    where auth.uid() is not null and ((p.media_type = 'video' and p.media_url is not null)
      or (p.media_type = 'link' and p.external_url ~* '(youtube\.com/(watch|shorts|embed|live)|youtu\.be/|vimeo\.com/[0-9]|\.(mp4|webm)(\?|$))'))
  ), activity as (
    select v.post_id, v.user_id, 1 as points, v.created_at from public.post_views v
    union all select l.post_id, l.user_id, 3, l.created_at from public.likes l
    union all select c.post_id, c.user_id, 4, c.created_at from public.comments c
  ), totals as (
    select r.id, r.created_at,
      (select count(*) from public.post_views v where v.post_id = r.id) as views,
      coalesce(sum(a.points), 0) as total,
      coalesce(sum(a.points) filter (where a.created_at > now() - interval '48 hours'), 0) as recent
    from reels r left join activity a on a.post_id = r.id and a.user_id <> r.user_id
    where p_source = 'all' or r.source = p_source
    group by r.id, r.created_at
  )
  select t.id, t.views from totals t
  order by case p_sort
      when 'popular' then t.total::double precision
      when 'trending' then t.recent::double precision
      when 'latest' then 0
      else (1 + t.total) / power(extract(epoch from now() - t.created_at) / 86400 + 1, 0.8)
    end desc, t.created_at desc, t.id
  limit least(greatest(p_limit, 1), 48) offset greatest(p_offset, 0);
$$;
revoke all on function public.spotlight_reels(text, text, int, int) from public, anon;
grant execute on function public.spotlight_reels(text, text, int, int) to authenticated;

-- Lets new uploads reach open Spotlight pages instantly.
do $$ begin
  alter publication supabase_realtime add table public.posts;
exception when duplicate_object or undefined_object then null;
end $$;
notify pgrst, 'reload schema';


-- ===== 20270109000100_story_comment_likes.sql =====
create table if not exists public.story_comment_likes (
  comment_id uuid not null references public.story_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (comment_id, user_id));

alter table public.story_comment_likes enable row level security;

drop policy if exists story_comment_likes_read on public.story_comment_likes;
create policy story_comment_likes_read on public.story_comment_likes for select using (
  exists(select 1 from public.story_comments c where c.id=comment_id) and not public.story_blocked(user_id));

drop policy if exists story_comment_likes_add on public.story_comment_likes;
create policy story_comment_likes_add on public.story_comment_likes for insert with check (
  auth.uid()=user_id and exists(select 1 from public.story_comments c where c.id=comment_id));

drop policy if exists story_comment_likes_remove on public.story_comment_likes;
create policy story_comment_likes_remove on public.story_comment_likes for delete using (auth.uid()=user_id);

grant select, insert, delete on public.story_comment_likes to authenticated;
notify pgrst, 'reload schema';


-- ===== 20270110000000_story_replies.sql =====
create table if not exists public.story_replies (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  comment_id uuid not null references public.story_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now());
create index if not exists story_replies_comment_idx on public.story_replies (comment_id, created_at);

alter table public.story_replies enable row level security;

drop policy if exists story_replies_read on public.story_replies;
create policy story_replies_read on public.story_replies for select using (
  exists(select 1 from public.story_comments c where c.id=comment_id) and not public.story_blocked(user_id));

drop policy if exists story_replies_add on public.story_replies;
create policy story_replies_add on public.story_replies for insert with check (
  auth.uid()=user_id and exists(select 1 from public.story_comments c where c.id=comment_id));

drop policy if exists story_replies_remove on public.story_replies;
create policy story_replies_remove on public.story_replies for delete using (
  auth.uid()=user_id or exists(select 1 from public.stories s where s.id=story_id and s.user_id=auth.uid()));

grant select, insert, delete on public.story_replies to authenticated;
notify pgrst, 'reload schema';


-- ===== 20270111000000_schema_refactor.sql =====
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


-- ===== 20270112000000_activity_center.sql =====
-- Activity Center: comment likes, mentions, previews, cleanup on undo and a grouped feed.
-- Run AFTER every earlier migration. Safe to run again.
begin;

-- 1. What each notification points at -----------------------------------------
-- comment_id is the top comment of the thread, reply_id the reply inside it (if any).
alter table public.notifications
  add column if not exists comment_id uuid references public.comments(id) on delete cascade,
  add column if not exists reply_id uuid references public.replies(id) on delete cascade;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like','comment','follow','reply','comment_like','mention')) not valid;
create index if not exists notifications_comment_idx on public.notifications (comment_id) where comment_id is not null;
create index if not exists notifications_reply_idx on public.notifications (reply_id) where reply_id is not null;

-- Older comment notices get their preview back: a notice and its comment were written
-- in the same transaction, so their timestamps are identical.
update public.notifications n set comment_id = c.id from public.comments c
  where n.type = 'comment' and n.comment_id is null
    and c.post_id = n.post_id and c.user_id = n.actor_id and c.created_at = n.created_at;
update public.notifications n set comment_id = r.comment_id, reply_id = r.id from public.replies r
  where n.type = 'reply' and n.reply_id is null
    and r.post_id = n.post_id and r.user_id = n.actor_id and r.created_at = n.created_at;

-- 2. Creating notifications ----------------------------------------------------
create or replace function public.create_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  actor uuid;
  post uuid;
  thread uuid;
  answer uuid;
  kind text;
  words text;
begin
  if tg_table_name = 'follows' then
    target := new.following_id; actor := new.follower_id; kind := 'follow';
  elsif tg_table_name = 'likes' then
    actor := new.user_id; post := new.post_id; kind := 'like';
    select p.user_id into target from public.posts p where p.id = new.post_id;
  elsif tg_table_name = 'comment_likes' then
    actor := new.user_id; thread := new.comment_id; kind := 'comment_like';
    select c.user_id, c.post_id into target, post from public.comments c where c.id = new.comment_id;
  elsif tg_table_name = 'comments' then
    actor := new.user_id; post := new.post_id; thread := new.id; words := new.body; kind := 'comment';
    select p.user_id into target from public.posts p where p.id = new.post_id;
  else
    actor := new.user_id; post := new.post_id; thread := new.comment_id; answer := new.id; words := new.body; kind := 'reply';
    select c.user_id into target from public.comments c where c.id = new.comment_id;
  end if;

  -- Nobody is told about their own actions.
  if target is not null and target <> actor then
    -- Liking or following again replaces the old notice instead of piling up.
    if kind in ('like', 'comment_like', 'follow') then
      delete from public.notifications n
      where n.recipient_id = target and n.actor_id = actor and n.type = kind
        and n.post_id is not distinct from post and n.comment_id is not distinct from thread;
    end if;
    insert into public.notifications (recipient_id, actor_id, post_id, comment_id, reply_id, type)
    values (target, actor, post, thread, answer, kind);
  end if;

  -- @username in a comment or reply. Whoever was told above is not told twice.
  if words is not null then
    insert into public.notifications (recipient_id, actor_id, post_id, comment_id, reply_id, type)
    select p.id, actor, post, thread, answer, 'mention'
    from (
      select distinct lower(rtrim(hit[2], '.')) as name
      from regexp_matches(words, '(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,30})', 'g') as hit
      limit 10
    ) named
    join public.profiles p on lower(p.username) = named.name
    where p.id <> actor and p.id is distinct from target;
  end if;
  return new;
end;
$$;

drop trigger if exists notify_comment_like on public.comment_likes;
create trigger notify_comment_like after insert on public.comment_likes
  for each row execute function public.create_notification();

-- 3. Undoing an action takes its notification away ------------------------------
create or replace function public.remove_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'follows' then
    delete from public.notifications n
    where n.type = 'follow' and n.actor_id = old.follower_id and n.recipient_id = old.following_id;
  elsif tg_table_name = 'likes' then
    delete from public.notifications n
    where n.type = 'like' and n.actor_id = old.user_id and n.post_id = old.post_id;
  else
    delete from public.notifications n
    where n.type = 'comment_like' and n.actor_id = old.user_id and n.comment_id = old.comment_id;
  end if;
  return old;
end;
$$;
drop trigger if exists unnotify_like on public.likes;
drop trigger if exists unnotify_comment_like on public.comment_likes;
drop trigger if exists unnotify_follow on public.follows;
create trigger unnotify_like after delete on public.likes for each row execute function public.remove_notification();
create trigger unnotify_comment_like after delete on public.comment_likes for each row execute function public.remove_notification();
create trigger unnotify_follow after delete on public.follows for each row execute function public.remove_notification();

-- 4. Settings, blocks and self-notifications -----------------------------------
create or replace function public.filter_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare s user_settings;
begin
  if new.actor_id = new.recipient_id then return null; end if;
  select * into s from user_settings where user_id = new.recipient_id;
  if (new.type = 'follow' and not s.notify_follows)
     or (new.type in ('like', 'comment_like') and not s.notify_likes)
     or (new.type in ('comment', 'reply', 'mention') and not s.notify_comments)
     or exists(select 1 from blocks where (blocker_id = new.recipient_id and blocked_id = new.actor_id)
                                       or (blocker_id = new.actor_id and blocked_id = new.recipient_id))
  then return null; end if;
  return new;
end $$;

create or replace function public.clear_notifications_on_block() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where (recipient_id = new.blocker_id and actor_id = new.blocked_id)
    or (recipient_id = new.blocked_id and actor_id = new.blocker_id);
  return new;
end $$;
drop trigger if exists clear_notifications_on_block on public.blocks;
create trigger clear_notifications_on_block after insert on public.blocks
  for each row execute function public.clear_notifications_on_block();
-- Notices left over from before these rules.
delete from public.notifications n where n.actor_id = n.recipient_id or exists(
  select 1 from public.blocks b where (b.blocker_id = n.recipient_id and b.blocked_id = n.actor_id)
                                   or (b.blocker_id = n.actor_id and b.blocked_id = n.recipient_id));

-- 5. The feed: likes of one post (or one comment) arrive as a single row -------
create or replace function public.activity_feed(p_limit int default 40)
returns table (
  key text, type text, post_id uuid, comment_id uuid, reply_id uuid, ids uuid[],
  actors jsonb, actor_count bigint, preview text, post jsonb, created_at timestamptz, unread boolean
)
language sql stable security invoker set search_path = public as $$
  with mine as (
    select n.id, n.actor_id, n.read, n.created_at,
      case n.type
        when 'like' then 'like:' || n.post_id
        when 'comment_like' then 'comment_like:' || n.comment_id
        else n.id::text
      end as grp
    from notifications n
    join profiles a on a.id = n.actor_id
    where n.recipient_id = auth.uid()
  ),
  grouped as (
    select m.grp, max(m.created_at) as latest, bool_or(not m.read) as unread,
      array_agg(m.id) as ids, count(distinct m.actor_id) as people,
      (array_agg(m.id order by m.created_at desc, m.id))[1] as newest
    from mine m
    group by m.grp
    order by latest desc
    limit least(greatest(p_limit, 1), 200)
  )
  select g.grp, n.type, n.post_id, n.comment_id, n.reply_id, g.ids,
    (select jsonb_agg(jsonb_build_object('id', t.id, 'username', t.username, 'full_name', t.full_name, 'avatar_url', t.avatar_url) order by t.at desc)
       from (
         select p.id, p.username, p.full_name, p.avatar_url, max(m.created_at) as at
         from mine m join profiles p on p.id = m.actor_id
         where m.grp = g.grp
         group by p.id, p.username, p.full_name, p.avatar_url
         order by at desc limit 2
       ) t),
    g.people,
    left(coalesce(r.body, c.body), 140),
    case when po.id is not null then jsonb_build_object(
      'id', po.id, 'media_type', po.media_type, 'media_url', po.media_url, 'media_urls', po.media_urls,
      'thumbnail_url', po.thumbnail_url, 'external_url', po.external_url, 'caption', left(po.caption, 80)) end,
    g.latest, g.unread
  from grouped g
  join notifications n on n.id = g.newest
  left join comments c on c.id = n.comment_id
  left join replies r on r.id = n.reply_id
  left join posts po on po.id = n.post_id
  order by g.latest desc
$$;
revoke all on function public.activity_feed(int) from public, anon;
grant execute on function public.activity_feed(int) to authenticated;

commit;
notify pgrst, 'reload schema';

-- ===== 20270113000000_chat_wallpapers.sql =====
-- Chat wallpapers: private to each person. Safe to run again.
create table if not exists public.chat_wallpapers (
  user_id uuid not null references public.profiles(id) on delete cascade,
  scope text not null check (char_length(scope) between 3 and 36), -- 'all' or the other person's id
  wallpaper text not null check (char_length(wallpaper) <= 30),
  primary key (user_id, scope)
);
alter table public.chat_wallpapers enable row level security;
drop policy if exists own_wallpapers on public.chat_wallpapers;
create policy own_wallpapers on public.chat_wallpapers for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.chat_wallpapers to authenticated;
notify pgrst, 'reload schema';

-- ===== 20270114000000_live_schema_reconciliation.sql =====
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

-- ===== 20270115000000_cleanup_duplicate_session_index.sql =====
-- Remove a confirmed duplicate legacy session index.
-- uq_sessions_id and uq_user_sessions_id both index public.user_sessions(id);
-- neither backs a constraint, so retaining one preserves uniqueness.
drop index if exists public.uq_user_sessions_id;

-- ===== 20270116000000_function_permissions_hardening.sql =====
-- Harden function execution and align chat_inbox with the checked-in migration.
begin;

-- SECURITY DEFINER trigger functions must only run through their owning triggers.
revoke all on function public.bump_conversation() from public, anon, authenticated;
revoke all on function public.check_username() from public, anon, authenticated;
revoke all on function public.clear_notifications_on_block() from public, anon, authenticated;
revoke all on function public.create_notification() from public, anon, authenticated;
revoke all on function public.filter_notification() from public, anon, authenticated;
revoke all on function public.guard_message() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.remove_notification() from public, anon, authenticated;
revoke all on function public.set_reaction_conversation() from public, anon, authenticated;
revoke all on function public.unfollow_on_block() from public, anon, authenticated;
revoke all on function public.keep_deleted() from public, anon, authenticated;
revoke all on function public.messages_before_update() from public, anon, authenticated;
revoke all on function public.create_conversation_participants() from public, anon, authenticated;

-- RLS helper functions are callable only by signed-in users. Their SECURITY
-- DEFINER behavior is required by the policies they support.
revoke all on function public.can_message(uuid,uuid) from public, anon;
grant execute on function public.can_message(uuid,uuid) to authenticated;
revoke all on function public.can_see_story(uuid,text) from public, anon;
grant execute on function public.can_see_story(uuid,text) to authenticated;
revoke all on function public.can_send_to(uuid) from public, anon;
grant execute on function public.can_send_to(uuid) to authenticated;
revoke all on function public.chat_member(uuid) from public, anon;
grant execute on function public.chat_member(uuid) to authenticated;
revoke all on function public.chat_open(uuid) from public, anon;
grant execute on function public.chat_open(uuid) to authenticated;
revoke all on function public.hidden_from_me(uuid) from public, anon;
grant execute on function public.hidden_from_me(uuid) to authenticated;
revoke all on function public.in_conversation(uuid) from public, anon;
grant execute on function public.in_conversation(uuid) to authenticated;
revoke all on function public.is_mutual(uuid,uuid) from public, anon;
grant execute on function public.is_mutual(uuid,uuid) to authenticated;
revoke all on function public.story_blocked(uuid) from public, anon;
grant execute on function public.story_blocked(uuid) to authenticated;

-- Authenticated RPCs used by the app; never callable by anonymous clients.
revoke all on function public.chat_inbox() from public, anon;
grant execute on function public.chat_inbox() to authenticated;
alter function public.chat_inbox() security invoker;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.mark_delivered() from public, anon;
grant execute on function public.mark_delivered() to authenticated;
revoke all on function public.mark_messages(uuid,boolean) from public, anon;
grant execute on function public.mark_messages(uuid,boolean) to authenticated;
revoke all on function public.record_view(uuid) from public, anon;
grant execute on function public.record_view(uuid) to authenticated;
revoke all on function public.spotlight_reels(text,text,integer,integer) from public, anon;
grant execute on function public.spotlight_reels(text,text,integer,integer) to authenticated;
revoke all on function public.story_poll(uuid) from public, anon;
grant execute on function public.story_poll(uuid) to authenticated;
revoke all on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;
revoke all on function public.trending_posts(integer,boolean) from public, anon;
grant execute on function public.trending_posts(integer,boolean) to authenticated;

-- Pin the search path for SECURITY DEFINER functions that use public objects.
alter function public.bump_conversation() set search_path = public, pg_temp;
alter function public.can_message(uuid,uuid) set search_path = public, pg_temp;
alter function public.can_see_story(uuid,text) set search_path = public, pg_temp;
alter function public.can_send_to(uuid) set search_path = public, pg_temp;
alter function public.chat_member(uuid) set search_path = public, pg_temp;
alter function public.chat_open(uuid) set search_path = public, pg_temp;
alter function public.check_username() set search_path = public, pg_temp;
alter function public.clear_notifications_on_block() set search_path = public, pg_temp;
alter function public.delete_my_account() set search_path = public, pg_temp;
alter function public.filter_notification() set search_path = public, pg_temp;
alter function public.guard_message() set search_path = public, pg_temp;
alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.hidden_from_me(uuid) set search_path = public, pg_temp;
alter function public.in_conversation(uuid) set search_path = public, pg_temp;
alter function public.is_mutual(uuid,uuid) set search_path = public, pg_temp;
alter function public.remove_notification() set search_path = public, pg_temp;
alter function public.set_reaction_conversation() set search_path = public, pg_temp;
alter function public.story_blocked(uuid) set search_path = public, pg_temp;
alter function public.story_poll(uuid) set search_path = public, pg_temp;
alter function public.unfollow_on_block() set search_path = public, pg_temp;

commit;
