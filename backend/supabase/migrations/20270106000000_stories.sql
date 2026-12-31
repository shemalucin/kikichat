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
