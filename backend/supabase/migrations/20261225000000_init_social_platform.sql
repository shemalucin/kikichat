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
