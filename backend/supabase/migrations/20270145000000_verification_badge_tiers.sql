-- Two admin-controlled verification tiers: a blue tick and a white tick.
-- Apply before deploying the backend that uses set_verification_badge().
begin;

alter table public.verified_badges drop constraint if exists verified_badges_kind_check;
-- The old single "verified" badge becomes the blue tick.
update public.verified_badges set kind = 'blue' where kind = 'verified';
alter table public.verified_badges
  add constraint verified_badges_kind_check check (kind in ('blue', 'white', 'premium'));

-- An account has at most one tick. "premium" is a separate membership label.
create unique index if not exists verified_badges_one_tick
  on public.verified_badges (user_id) where kind in ('blue', 'white');

-- Clients may read badges; only the backend may change them.
revoke all on table public.verified_badges from anon, authenticated;
grant select on table public.verified_badges to anon, authenticated;
grant select, insert, update, delete on table public.verified_badges to service_role;

-- Assign, change or revoke (p_tier null) a tick, with its audit entry, in one transaction.
create or replace function public.set_verification_badge(p_user uuid, p_tier text, p_admin uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  previous text;
begin
  if p_tier is not null and p_tier not in ('blue', 'white') then
    raise exception using errcode = '22023', message = 'invalid_badge_tier';
  end if;
  -- Serialise concurrent changes to the same account.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select kind into previous from public.verified_badges
    where user_id = p_user and kind in ('blue', 'white');
  if previous is not distinct from p_tier then
    return p_tier;
  end if;
  delete from public.verified_badges where user_id = p_user and kind in ('blue', 'white');
  if p_tier is not null then
    insert into public.verified_badges (user_id, kind) values (p_user, p_tier);
  end if;
  insert into public.admin_audit_log (admin_id, action, target)
    values (p_admin, case when p_tier is null then 'revoke_badge_' || previous else 'set_badge_' || p_tier end, p_user::text);
  return p_tier;
end;
$$;
revoke all on function public.set_verification_badge(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.set_verification_badge(uuid, text, uuid) to service_role;

commit;
notify pgrst, 'reload schema';
