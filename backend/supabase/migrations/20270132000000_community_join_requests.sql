begin;
create or replace function private.kc_is_community_admin(p_community_id uuid)
returns boolean language sql stable security definer set search_path=''
as $fn$ select exists(
  select 1 from public.community_members m
  where m.community_id=p_community_id and m.user_id=(select auth.uid())
    and m.role in ('admin','moderator') and m.status='active'
) $fn$;
revoke all on function private.kc_is_community_admin(uuid) from public,anon,authenticated;
grant execute on function private.kc_is_community_admin(uuid) to authenticated;
drop policy if exists kc_community_members_review_update on public.community_members;
create policy kc_community_members_review_update on public.community_members for update to authenticated
using(private.kc_is_community_admin(community_id) and role='member' and status='pending')
with check(private.kc_is_community_admin(community_id) and role='member' and status in ('active','banned'));
drop policy if exists kc_community_members_review_delete on public.community_members;
create policy kc_community_members_review_delete on public.community_members for delete to authenticated
using(private.kc_is_community_admin(community_id) and role='member' and status='pending');
commit;