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
