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
