-- Enforce private-account visibility and comment preferences at the database boundary.
begin;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to anon, authenticated;

create or replace function private.is_private_account(owner_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select coalesce((select s.private_account from public.user_settings s where s.user_id=owner_id),false)
$$;
create or replace function private.can_comment_on_post(owner_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select coalesce((select s.allow_comments from public.user_settings s where s.user_id=owner_id),'everyone') = 'everyone'
    or (select s.allow_comments from public.user_settings s where s.user_id=owner_id) is null
    or (coalesce((select s.allow_comments from public.user_settings s where s.user_id=owner_id),'everyone')='following'
      and exists(select 1 from public.follows f where f.follower_id=(select auth.uid()) and f.following_id=owner_id))
    or (coalesce((select s.allow_comments from public.user_settings s where s.user_id=owner_id),'everyone')='mutual'
      and exists(select 1 from public.follows f where f.follower_id=(select auth.uid()) and f.following_id=owner_id)
      and exists(select 1 from public.follows f where f.follower_id=owner_id and f.following_id=(select auth.uid())))
    or (select auth.uid())=owner_id
$$;
revoke all on function private.is_private_account(uuid) from public,anon;
revoke all on function private.can_comment_on_post(uuid) from public,anon;
grant execute on function private.is_private_account(uuid) to anon, authenticated;
grant execute on function private.can_comment_on_post(uuid) to authenticated;

drop policy if exists private_account_posts on public.posts;
create policy private_account_posts on public.posts as restrictive for select to anon, authenticated
using (
  not private.is_private_account(user_id)
  or user_id=(select auth.uid())
  or exists(select 1 from public.follows f where f.follower_id=(select auth.uid()) and f.following_id=posts.user_id)
);

drop policy if exists account_comment_preferences on public.comments;
create policy account_comment_preferences on public.comments as restrictive for insert to authenticated
with check (
  exists(select 1 from public.posts p where p.id=comments.post_id and private.can_comment_on_post(p.user_id))
);
commit;