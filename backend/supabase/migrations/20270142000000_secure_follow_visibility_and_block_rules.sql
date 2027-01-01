begin;

-- SELECT policies are permissive by default. Remove the old "public" policy
-- that made the separate blocked-user policy ineffective.
drop policy if exists "Follows are public" on public.follows;
drop policy if exists hide_blocked on public.follows;
drop policy if exists follows_visible_to_members on public.follows;
create policy follows_visible_to_members
  on public.follows for select to authenticated
  using (
    not public.hidden_from_me(follower_id)
    and not public.hidden_from_me(following_id)
  );

-- Ensure the block check is restrictive so it cannot be bypassed by the
-- separate "Users follow" insert policy.
drop policy if exists no_follow_blocked on public.follows;
drop policy if exists follows_no_blocked_accounts on public.follows;
create policy follows_no_blocked_accounts
  on public.follows as restrictive
  for insert to authenticated
  with check (
    follower_id = (select auth.uid())
    and follower_id <> following_id
    and not public.hidden_from_me(following_id)
  );

-- Keep follow reads and writes limited to signed-in accounts.
revoke all on table public.follows from anon;
grant select, insert, delete on table public.follows to authenticated;

commit;
notify pgrst, 'reload schema';
