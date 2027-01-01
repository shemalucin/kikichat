begin;

-- Existing accounts created before the expanded settings migration need a
-- settings row so the app can load activity, appearance, and chat preferences.
insert into public.user_settings (user_id)
select p.id
from public.profiles p
where not exists (
  select 1 from public.user_settings s where s.user_id = p.id
)
on conflict (user_id) do nothing;

-- Direct profile lookup must obey the same verification and account-status
-- rules as profile search. Owners can always view their own account.
drop policy if exists profiles_visible_to_members on public.profiles;
create policy profiles_visible_to_members
  on public.profiles for select to authenticated
  using (
    (select auth.uid()) is not null
    and not public.hidden_from_me(id)
    and (
      id = (select auth.uid())
      or (
        account_status = 'active'
        and exists (
          select 1 from auth.users u
          where u.id = profiles.id and u.email_confirmed_at is not null
        )
      )
    )
  );

-- A signed-in user can follow only a verified, active, non-blocked account.
-- Keep this restrictive so it also applies alongside the older owner policy.
drop policy if exists follows_no_blocked_accounts on public.follows;
create policy follows_no_blocked_accounts
  on public.follows as restrictive
  for insert to authenticated
  with check (
    follower_id = (select auth.uid())
    and follower_id <> following_id
    and not public.hidden_from_me(following_id)
    and exists (
      select 1 from public.profiles p
      join auth.users u on u.id = p.id
      where p.id = follows.following_id
        and p.account_status = 'active'
        and u.email_confirmed_at is not null
    )
  );

-- Blocked accounts must not leak activity through likes/comments/replies.
-- These restrictive policies combine with existing visibility policies.
drop policy if exists likes_blocked_users_not_visible on public.likes;
create policy likes_blocked_users_not_visible
  on public.likes as restrictive
  for select to authenticated
  using (not public.hidden_from_me(user_id));

drop policy if exists comments_blocked_users_not_visible on public.comments;
create policy comments_blocked_users_not_visible
  on public.comments as restrictive
  for select to authenticated
  using (not public.hidden_from_me(user_id));

drop policy if exists replies_blocked_users_not_visible on public.replies;
create policy replies_blocked_users_not_visible
  on public.replies as restrictive
  for select to authenticated
  using (not public.hidden_from_me(user_id));

commit;
notify pgrst, 'reload schema';
