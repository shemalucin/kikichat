-- A block is mutual for visibility and interaction: neither account sees the other.
create or replace function public.hidden_from_me(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = owner)
       or (b.blocker_id = owner and b.blocked_id = auth.uid())
  );
$$;

grant execute on function public.hidden_from_me(uuid) to anon, authenticated;

-- Restrictive policies apply on top of every existing read policy.
drop policy if exists hide_blocked on public.profiles;
create policy hide_blocked on public.profiles as restrictive for select to anon, authenticated
using (not public.hidden_from_me(id));

drop policy if exists hide_blocked on public.posts;
create policy hide_blocked on public.posts as restrictive for select to anon, authenticated
using (not public.hidden_from_me(user_id));

drop policy if exists hide_blocked on public.likes;
create policy hide_blocked on public.likes as restrictive for select to anon, authenticated
using (not public.hidden_from_me(user_id));

drop policy if exists hide_blocked on public.comments;
create policy hide_blocked on public.comments as restrictive for select to anon, authenticated
using (not public.hidden_from_me(user_id));

drop policy if exists hide_blocked on public.replies;
create policy hide_blocked on public.replies as restrictive for select to anon, authenticated
using (not public.hidden_from_me(user_id));

drop policy if exists hide_blocked on public.follows;
create policy hide_blocked on public.follows as restrictive for select to anon, authenticated
using (not public.hidden_from_me(follower_id) and not public.hidden_from_me(following_id));

-- No liking or replying on a post you can no longer see.
drop policy if exists visible_post_only on public.likes;
create policy visible_post_only on public.likes as restrictive for insert to authenticated
with check (exists(select 1 from public.posts p where p.id = post_id));

drop policy if exists visible_post_only on public.comments;
create policy visible_post_only on public.comments as restrictive for insert to authenticated
with check (exists(select 1 from public.posts p where p.id = post_id));

drop policy if exists visible_post_only on public.replies;
create policy visible_post_only on public.replies as restrictive for insert to authenticated
with check (exists(select 1 from public.posts p where p.id = post_id));

drop policy if exists no_follow_blocked on public.follows;
create policy no_follow_blocked on public.follows as restrictive for insert to authenticated
with check (not public.hidden_from_me(following_id));

-- Search must obey the policies above.
alter function public.search_profiles(text, int) security invoker;

create or replace function public.unfollow_on_block()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and following_id = new.blocked_id)
     or (follower_id = new.blocked_id and following_id = new.blocker_id);
  return new;
end $$;

drop trigger if exists unfollow_on_block on public.blocks;
create trigger unfollow_on_block after insert on public.blocks
for each row execute function public.unfollow_on_block();
