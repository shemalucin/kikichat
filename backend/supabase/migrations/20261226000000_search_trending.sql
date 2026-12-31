-- Search, Trending Now, view counting and notifications.
-- Run AFTER 20261225010000_auth_upgrade.sql.
-- Additive only: no existing table or row is changed, dropped or emptied. Safe to run more than once.

-- 1. One view per signed-in person per post, so refreshing cannot inflate a ranking.
create table if not exists public.post_views (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.post_views enable row level security;
-- No policies: rows are written and counted only through the functions below.
revoke all on table public.post_views from public, anon, authenticated;

create index if not exists likes_post_idx on public.likes(post_id);
create index if not exists replies_post_idx on public.replies(post_id);
create index if not exists posts_user_idx on public.posts(user_id, created_at desc);

create or replace function public.record_view(p_post_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.post_views (post_id, user_id)
  select p.id, auth.uid() from public.posts p
  where p.id = p_post_id and auth.uid() is not null and p.user_id <> auth.uid()
  on conflict do nothing;
$$;

-- 2. People search. Accounts that never verified their email are left out.
--    Every word typed must appear in the username or the full name. An empty search lists popular members.
create or replace function public.search_profiles(p_query text, p_limit int default 20)
returns setof public.profiles
language sql stable security definer set search_path = '' as $$
  with q as (select lower(ltrim(trim(coalesce(p_query, '')), '@')) as term)
  select p.*
  from public.profiles p
  join auth.users u on u.id = p.id
  cross join q
  where u.email_confirmed_at is not null
    and (q.term <> '' or p.id is distinct from auth.uid())
    and not exists (
      select 1 from regexp_split_to_table(q.term, '\s+') as word
      where word <> ''
        and strpos(lower(p.username), word) = 0
        and strpos(lower(p.full_name), word) = 0
    )
  order by
    (lower(p.username) = q.term) desc,
    (q.term <> '' and strpos(lower(p.username), q.term) = 1) desc,
    (q.term <> '' and strpos(lower(p.full_name), q.term) = 1) desc,
    (select count(*) from public.follows f where f.following_id = p.id) desc,
    p.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- 3. Trending ranking.
--    points = 1 + views + 3 x likes + 4 x people who commented + interactions in the last 48 hours
--    score  = points / (age in days + 1) ^ 0.8
--    The author's own views, likes and comments never count.
create or replace function public.trending_posts(p_limit int default 5, p_videos_only boolean default false)
returns table (post_id uuid, views bigint, likes bigint, comments bigint, score double precision)
language sql stable security definer set search_path = '' as $$
  with activity as (
    select v.post_id, v.user_id, 'view' as kind, v.created_at from public.post_views v
    union all
    select l.post_id, l.user_id, 'like', l.created_at from public.likes l
    union all
    select c.post_id, c.user_id, 'comment', c.created_at from public.comments c
    union all
    select r.post_id, r.user_id, 'comment', r.created_at from public.replies r
  ),
  totals as (
    select p.id, p.created_at,
      count(distinct a.user_id) filter (where a.kind = 'view') as views,
      count(distinct a.user_id) filter (where a.kind = 'like') as likes,
      count(distinct a.user_id) filter (where a.kind = 'comment') as commenters,
      count(distinct (a.user_id, a.kind)) filter (where a.created_at > now() - interval '48 hours') as recent
    from public.posts p
    left join activity a on a.post_id = p.id and a.user_id <> p.user_id
    where (p.media_url is not null or p.external_url is not null)
      and (not p_videos_only
        or (p.media_type = 'video' and p.media_url is not null)
        or (p.media_type = 'link' and p.external_url ~* '(youtube\.com|youtu\.be|vimeo\.com|\.(mp4|webm)(\?|$))'))
    group by p.id, p.created_at
  )
  select t.id, t.views, t.likes, t.commenters,
    (1 + t.views + 3 * t.likes + 4 * t.commenters + t.recent)
      / power(greatest(extract(epoch from now() - t.created_at), 0) / 86400 + 1, 0.8)
  from totals t
  order by 5 desc, t.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.record_view(uuid) from public, anon;
revoke all on function public.search_profiles(text, int) from public, anon;
revoke all on function public.trending_posts(int, boolean) from public, anon;
grant execute on function public.record_view(uuid) to authenticated;
grant execute on function public.search_profiles(text, int) to authenticated;
grant execute on function public.trending_posts(int, boolean) to authenticated;

-- 4. Notifications. The table existed but nothing ever wrote to it.
create or replace function public.create_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  actor uuid;
  post uuid;
  kind text;
begin
  if tg_table_name = 'follows' then
    target := new.following_id; actor := new.follower_id; kind := 'follow';
  else
    actor := new.user_id; post := new.post_id;
    if tg_table_name = 'replies' then
      select c.user_id into target from public.comments c where c.id = new.comment_id;
      kind := 'reply';
    else
      select p.user_id into target from public.posts p where p.id = new.post_id;
      kind := case tg_table_name when 'likes' then 'like' else 'comment' end;
    end if;
  end if;
  if target is null or target = actor then return new; end if;
  -- Liking or following again replaces the old notice instead of piling up.
  if kind in ('like', 'follow') then
    delete from public.notifications n
    where n.recipient_id = target and n.actor_id = actor and n.type = kind and n.post_id is not distinct from post;
  end if;
  insert into public.notifications (recipient_id, actor_id, post_id, type) values (target, actor, post, kind);
  return new;
end;
$$;

drop trigger if exists notify_like on public.likes;
drop trigger if exists notify_comment on public.comments;
drop trigger if exists notify_reply on public.replies;
drop trigger if exists notify_follow on public.follows;
create trigger notify_like after insert on public.likes for each row execute function public.create_notification();
create trigger notify_comment after insert on public.comments for each row execute function public.create_notification();
create trigger notify_reply after insert on public.replies for each row execute function public.create_notification();
create trigger notify_follow after insert on public.follows for each row execute function public.create_notification();

notify pgrst, 'reload schema';
