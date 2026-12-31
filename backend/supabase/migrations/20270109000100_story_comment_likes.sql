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
