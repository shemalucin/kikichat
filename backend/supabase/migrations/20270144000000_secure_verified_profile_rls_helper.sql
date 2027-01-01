begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_verified_active_profile(profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = profile_id
      and p.account_status = 'active'
      and u.email_confirmed_at is not null
  );
$$;
revoke all on function private.is_verified_active_profile(uuid) from public, anon;
grant execute on function private.is_verified_active_profile(uuid) to authenticated;

drop policy if exists profiles_visible_to_members on public.profiles;
create policy profiles_visible_to_members
  on public.profiles for select to authenticated
  using (
    (select auth.uid()) is not null
    and not public.hidden_from_me(id)
    and (
      id = (select auth.uid())
      or private.is_verified_active_profile(id)
    )
  );

drop policy if exists follows_no_blocked_accounts on public.follows;
create policy follows_no_blocked_accounts
  on public.follows as restrictive
  for insert to authenticated
  with check (
    follower_id = (select auth.uid())
    and follower_id <> following_id
    and not public.hidden_from_me(following_id)
    and private.is_verified_active_profile(following_id)
  );

commit;
notify pgrst, 'reload schema';
