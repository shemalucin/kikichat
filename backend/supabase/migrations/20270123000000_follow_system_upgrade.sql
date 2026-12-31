-- Follow safety, relationship state, and automatic chat discovery.
begin;

-- Keep an immutable rolling event ledger so unfollowing cannot reset the quota.
create index if not exists follow_action_events_actor_created_idx
  on public.follow_action_events (follower_id, created_at desc);

create or replace function public.enforce_rolling_follow_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.follower_id = new.following_id then
    raise exception using errcode = '23514', message = 'cannot_follow_self';
  end if;

  -- Serialize concurrent follow attempts by the same account.
  perform pg_advisory_xact_lock(hashtextextended(new.follower_id::text, 781923));

  if (
    select count(*)
    from public.follow_action_events e
    where e.follower_id = new.follower_id
      and e.created_at > now() - interval '24 hours'
  ) >= 20 then
    raise exception using
      errcode = 'P0001',
      message = 'DAILY_FOLLOW_LIMIT_EXCEEDED',
      detail = 'You have reached the daily limit of 20 follows. Please try again tomorrow.';
  end if;

  insert into public.follow_action_events (follower_id, following_id)
  values (new.follower_id, new.following_id);

  return new;
end;
$$;
revoke all on function public.enforce_rolling_follow_limit() from public, anon, authenticated;

-- A follow creates a shared conversation row immediately, making the person
-- discoverable in both inboxes without requiring a manual search.
create or replace function public.ensure_chat_after_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversations (user1_id, user2_id)
  values (new.follower_id, new.following_id)
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.ensure_chat_after_follow() from public, anon, authenticated;

drop trigger if exists follows_ensure_chat on public.follows;
create trigger follows_ensure_chat
after insert on public.follows
for each row execute function public.ensure_chat_after_follow();

-- Mutual status is derived from the two authoritative follow rows, never
-- stored redundantly where it could become stale.
create or replace view public.mutual_friends
with (security_invoker = true)
as
select f.follower_id as user_id,
       f.following_id as friend_id,
       greatest(f.created_at, reverse_follow.created_at) as became_mutual_at
from public.follows f
join public.follows reverse_follow
  on reverse_follow.follower_id = f.following_id
 and reverse_follow.following_id = f.follower_id;

grant select on public.mutual_friends to authenticated;

commit;
