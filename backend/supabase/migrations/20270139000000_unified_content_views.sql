-- Unified, accurate view tracking and a well-organized creator dashboard.
--
-- One ledger, public.content_view_events, records views for every kind of content:
-- posts (images, videos, songs, text, links) and stories. A view is counted only when:
--   * the viewer is signed in and is not the creator,
--   * the content exists and is still visible (stories must not be expired, and the
--     viewer must be allowed to see the story's audience),
--   * the same viewer has not viewed the same content in the last 30 minutes.
--
-- Every dashboard number (totals, daily chart, growth, per-kind breakdown and
-- per-content rows) is computed from this one ledger with the same definition, so the
-- numbers always agree with each other. Repeat views after the cooldown count again,
-- while unique reach is always the number of distinct viewers.
--
-- Safe to run on an existing database: it only adds a table, indexes, triggers and
-- functions, backfills history without duplicating rows, and keeps the older RPCs
-- working against the new ledger.

begin;

-- 1. The unified view ledger ------------------------------------------------------------
create table if not exists public.content_view_events (
  id bigint generated always as identity primary key,
  content_type text not null check (content_type in ('post', 'story')),
  content_id uuid not null,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  source text not null default 'app'
    check (source in ('feed', 'reel', 'post', 'profile', 'story', 'search', 'spotlight', 'link', 'chat', 'share', 'app')),
  created_at timestamptz not null default now(),
  constraint content_view_events_no_self_view check (creator_id <> viewer_id)
);

create index if not exists content_view_events_creator_time_idx
  on public.content_view_events (creator_id, created_at desc);
create index if not exists content_view_events_creator_type_time_idx
  on public.content_view_events (creator_id, content_type, created_at desc);
create index if not exists content_view_events_target_viewer_time_idx
  on public.content_view_events (content_type, content_id, viewer_id, created_at desc);
create index if not exists content_view_events_viewer_time_idx
  on public.content_view_events (viewer_id, created_at desc);

alter table public.content_view_events enable row level security;
drop policy if exists "View events are visible to creator and viewer" on public.content_view_events;
create policy "View events are visible to creator and viewer" on public.content_view_events
  for select to authenticated
  using (creator_id = (select auth.uid()) or viewer_id = (select auth.uid()));

revoke all on table public.content_view_events from public, anon, authenticated;
grant select on table public.content_view_events to authenticated;

-- Live dashboard refresh. Best effort: local/plain Postgres may not have the publication.
do $$ begin
  alter publication supabase_realtime add table public.content_view_events;
exception
  when others then null;
end $$;

-- Remove events whose content no longer exists, then keep that true with triggers.
delete from public.content_view_events e
where (e.content_type = 'post' and not exists (select 1 from public.posts p where p.id = e.content_id))
   or (e.content_type = 'story' and not exists (select 1 from public.stories s where s.id = e.content_id));

create or replace function public.cleanup_content_view_events()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.content_view_events
  where content_type = tg_argv[0] and content_id = old.id;
  return old;
end $$;
revoke all on function public.cleanup_content_view_events() from public, anon, authenticated;

drop trigger if exists posts_cleanup_view_events on public.posts;
create trigger posts_cleanup_view_events
  after delete on public.posts for each row execute function public.cleanup_content_view_events('post');
drop trigger if exists stories_cleanup_view_events on public.stories;
create trigger stories_cleanup_view_events
  after delete on public.stories for each row execute function public.cleanup_content_view_events('story');

-- Backfill qualified views that were already recorded by the earlier trackers so the
-- dashboard starts with real history. Both inserts are idempotent.
insert into public.content_view_events (content_type, content_id, creator_id, viewer_id, source, created_at)
select 'post', e.post_id, e.creator_id, e.viewer_id, 'app', e.created_at
from public.creator_view_events e
where e.creator_id <> e.viewer_id
  and exists (select 1 from public.posts p where p.id = e.post_id)
  and not exists (
    select 1 from public.content_view_events c
    where c.content_type = 'post' and c.content_id = e.post_id
      and c.viewer_id = e.viewer_id and c.created_at = e.created_at
  );

insert into public.content_view_events (content_type, content_id, creator_id, viewer_id, source, created_at)
select 'story', v.story_id, s.user_id, v.viewer_id, 'story', v.viewed_at
from public.story_views v
join public.stories s on s.id = v.story_id
where v.viewer_id <> s.user_id
  and not exists (
    select 1 from public.content_view_events c
    where c.content_type = 'story' and c.content_id = v.story_id and c.viewer_id = v.viewer_id
  );

-- 2. Recording a view -------------------------------------------------------------------
-- The single entry point used by the app. It also keeps the older per-viewer tables in
-- sync: post_views (Trending ranking) and story_views (story seen state + viewer list).
create or replace function public.record_content_view(p_content_type text, p_content_id uuid, p_source text default 'app')
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_viewer uuid := auth.uid();
  v_creator uuid;
  v_source text;
  v_inserted integer := 0;
begin
  if v_viewer is null or p_content_id is null then return false; end if;

  v_source := case
    when p_source in ('feed', 'reel', 'post', 'profile', 'story', 'search', 'spotlight', 'link', 'chat', 'share') then p_source
    else 'app'
  end;

  if p_content_type = 'post' then
    select p.user_id into v_creator from public.posts p where p.id = p_content_id;
    if v_creator is null or v_creator = v_viewer then return false; end if;
    insert into public.post_views (post_id, user_id)
    values (p_content_id, v_viewer)
    on conflict do nothing;
  elsif p_content_type = 'story' then
    select s.user_id into v_creator
    from public.stories s
    where s.id = p_content_id
      and s.expires_at > now()
      and public.can_see_story(s.user_id, s.audience);
    if v_creator is null or v_creator = v_viewer then return false; end if;
    insert into public.story_views (story_id, viewer_id)
    values (p_content_id, v_viewer)
    on conflict do nothing;
  else
    return false;
  end if;

  -- One view per viewer per piece of content in any 30-minute window, even when two
  -- tabs or devices try at the same moment.
  perform pg_advisory_xact_lock(hashtextextended(p_content_type || ':' || p_content_id::text || ':' || v_viewer::text, 0));
  if exists (
    select 1 from public.content_view_events e
    where e.content_type = p_content_type and e.content_id = p_content_id
      and e.viewer_id = v_viewer and e.created_at > now() - interval '30 minutes'
  ) then
    return false;
  end if;

  insert into public.content_view_events (content_type, content_id, creator_id, viewer_id, source)
  values (p_content_type, p_content_id, v_creator, v_viewer, v_source);
  get diagnostics v_inserted = row_count;
  return v_inserted > 0;
end $$;
revoke all on function public.record_content_view(text, uuid, text) from public, anon;
grant execute on function public.record_content_view(text, uuid, text) to authenticated;

-- Older clients still call record_creator_view(uuid); keep it working on the new ledger.
create or replace function public.record_creator_view(p_post_id uuid)
returns boolean language sql security definer set search_path = '' as $$
  select public.record_content_view('post', p_post_id, 'app');
$$;
revoke all on function public.record_creator_view(uuid) from public, anon;
grant execute on function public.record_creator_view(uuid) to authenticated;

-- 3. Internal, owner-scoped helpers ------------------------------------------------------
-- Counts likes, comments, shares and saves for one creator between two optional instants.
create or replace function public.creator_engagement_counts(p_uid uuid, p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'likes', (select count(*) from public.likes l join public.posts p on p.id = l.post_id
      where p.user_id = p_uid
        and (p_from is null or l.created_at >= p_from) and (p_to is null or l.created_at < p_to)),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.user_id = p_uid
        and (p_from is null or c.created_at >= p_from) and (p_to is null or c.created_at < p_to)),
    'shares', (select count(*) from public.creator_share_events s
      where s.creator_id = p_uid
        and (p_from is null or s.created_at >= p_from) and (p_to is null or s.created_at < p_to)),
    'saves', (select count(*) from public.saved_items si
      where si.user_id <> p_uid
        and si.item_id in (select p.id::text from public.posts p where p.user_id = p_uid)
        and (p_from is null or si.created_at >= p_from) and (p_to is null or si.created_at < p_to))
      + (select count(*) from public.saved_posts sp join public.posts p on p.id = sp.post_id
        where p.user_id = p_uid and sp.user_id <> p_uid
          and (p_from is null or sp.created_at >= p_from) and (p_to is null or sp.created_at < p_to))
  );
$$;
revoke all on function public.creator_engagement_counts(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- One row per piece of content the creator owns, with every metric normalized.
-- Kind is a single, non-overlapping label used by the dashboard sections:
--   story  -> any story
--   song   -> a post with a song attached
--   video / image / text / link -> the post's own media type
-- thumbnail_url is always the content's own image/video still (never the song artwork).
-- artwork_url is the song cover, when the content has one.
create or replace function public.creator_content_metrics(p_uid uuid, p_since timestamptz)
returns table (
  id uuid, content_type text, kind text, media_type text, caption text, created_at timestamptz,
  thumbnail_url text, artwork_url text,
  views bigint, reach bigint, period_views bigint, period_reach bigint,
  likes bigint, comments bigint, shares bigint, saves bigint
) language sql stable security definer set search_path = '' as $$
  with posts as (
    select p.id, 'post'::text as content_type,
      case when p.audio_track_id is not null then 'song' else p.media_type end as kind,
      p.media_type as media_type,
      coalesce(p.caption, '') as caption, p.created_at,
      case
        when p.media_type = 'video' then coalesce(p.thumbnail_url, p.media_url)
        when p.media_type = 'image' then coalesce(p.media_urls[1], p.media_url)
        else null
      end as thumbnail_url,
      case when p.audio_track_id is not null then p.audio_artwork_url else null end as artwork_url
    from public.posts p
    where p.user_id = p_uid
  ),
  stories as (
    select s.id, 'story'::text as content_type, 'story'::text as kind,
      s.media_type as media_type,
      coalesce(s.caption, '') as caption, s.created_at,
      case when s.media_type in ('image', 'video') then s.media_url else null end as thumbnail_url,
      s.music_data ->> 'art' as artwork_url
    from public.stories s
    where s.user_id = p_uid
  ),
  content as (
    select * from posts union all select * from stories
  )
  select c.id, c.content_type, c.kind, c.media_type, c.caption, c.created_at, c.thumbnail_url, c.artwork_url,
    coalesce(ev.all_views, 0)::bigint as views,
    coalesce(ev.all_reach, 0)::bigint as reach,
    coalesce(ev.period_views, 0)::bigint as period_views,
    coalesce(ev.period_reach, 0)::bigint as period_reach,
    case when c.content_type = 'story'
      then (select count(*) from public.story_likes sl where sl.story_id = c.id)
      else (select count(*) from public.likes l where l.post_id = c.id) end as likes,
    case when c.content_type = 'story'
      then (select count(*) from public.story_comments sc where sc.story_id = c.id)
      else (select count(*) from public.comments cm where cm.post_id = c.id) end as comments,
    case when c.content_type = 'story' then 0::bigint
      else (select count(*) from public.creator_share_events sh where sh.post_id = c.id) end as shares,
    case when c.content_type = 'story' then 0::bigint
      else (select count(*) from public.saved_items si
              where si.item_id = c.id::text and si.item_type in ('post', 'video', 'spotlight'))
         + (select count(*) from public.saved_posts sp where sp.post_id = c.id) end as saves
  from content c
  left join lateral (
    select
      count(*) as all_views,
      count(distinct e.viewer_id) as all_reach,
      count(*) filter (where e.created_at >= p_since) as period_views,
      count(distinct e.viewer_id) filter (where e.created_at >= p_since) as period_reach
    from public.content_view_events e
    where e.creator_id = p_uid and e.content_type = c.content_type and e.content_id = c.id
  ) ev on true;
$$;
revoke all on function public.creator_content_metrics(uuid, timestamptz) from public, anon, authenticated;

-- 4. Dashboard RPCs (owner only) -----------------------------------------------------------
create or replace function public.creator_views_summary(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 30), 7), 30);
  -- Whole days, including today, so the period always has exactly v_days chart buckets.
  v_since timestamptz := date_trunc('day', now()) - make_interval(days => v_days - 1);
  v_prev timestamptz := v_since - make_interval(days => v_days);
  v jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;

  with metrics as (
    select * from public.creator_content_metrics(v_uid, v_since)
  ),
  events as (
    select e.content_type, e.content_id, e.viewer_id, e.created_at
    from public.content_view_events e
    where e.creator_id = v_uid
  ),
  view_stats as (
    select
      count(*) as views,
      count(distinct viewer_id) as reach,
      count(*) filter (where created_at >= v_since) as period_views,
      count(distinct viewer_id) filter (where created_at >= v_since) as period_reach,
      count(*) filter (where created_at >= v_prev and created_at < v_since) as prev_views,
      count(distinct viewer_id) filter (where created_at >= v_prev and created_at < v_since) as prev_reach
    from events
  ),
  published as (
    select
      (select count(*) from public.posts p where p.user_id = v_uid) as posts,
      (select count(*) from public.posts p where p.user_id = v_uid and p.created_at >= v_since) as posts_period,
      (select count(*) from public.stories s where s.user_id = v_uid) as stories,
      (select count(*) from public.stories s where s.user_id = v_uid and s.created_at >= v_since) as stories_period
  ),
  period_eng as (select public.creator_engagement_counts(v_uid, v_since, null) as e),
  prev_eng as (select public.creator_engagement_counts(v_uid, v_prev, v_since) as e),
  all_eng as (select public.creator_engagement_counts(v_uid, null, null) as e),
  days as (
    select gs::date as day from generate_series(v_since::date, now()::date, interval '1 day') gs
  ),
  daily as (
    select d.day,
      count(e.viewer_id)::int as views,
      count(distinct e.viewer_id)::int as reach
    from days d
    left join events e on e.created_at::date = d.day
    group by d.day
  ),
  kinds as (
    select m.kind,
      count(*)::int as content,
      coalesce(sum(m.period_views), 0)::int as views,
      coalesce(sum(m.views), 0)::int as all_time_views,
      coalesce(sum(m.likes), 0)::int as likes,
      coalesce(sum(m.comments), 0)::int as comments,
      coalesce(sum(m.shares), 0)::int as shares,
      coalesce(sum(m.saves), 0)::int as saves
    from metrics m
    group by m.kind
  ),
  kind_reach as (
    select m.kind, count(distinct e.viewer_id)::int as reach
    from metrics m
    join events e on e.content_type = m.content_type and e.content_id = m.id and e.created_at >= v_since
    group by m.kind
  )
  select jsonb_build_object(
    'period_days', v_days,
    'since', v_since,
    'totals', jsonb_build_object(
      'views', vs.period_views, 'reach', vs.period_reach,
      'likes', (pe.e ->> 'likes')::bigint, 'comments', (pe.e ->> 'comments')::bigint,
      'shares', (pe.e ->> 'shares')::bigint, 'saves', (pe.e ->> 'saves')::bigint,
      'published', pub.posts_period + pub.stories_period
    ),
    'all_time', jsonb_build_object(
      'views', vs.views, 'reach', vs.reach,
      'likes', (ae.e ->> 'likes')::bigint, 'comments', (ae.e ->> 'comments')::bigint,
      'shares', (ae.e ->> 'shares')::bigint, 'saves', (ae.e ->> 'saves')::bigint,
      'published', pub.posts + pub.stories
    ),
    'previous', jsonb_build_object(
      'views', vs.prev_views, 'reach', vs.prev_reach,
      'likes', (pve.e ->> 'likes')::bigint, 'comments', (pve.e ->> 'comments')::bigint,
      'shares', (pve.e ->> 'shares')::bigint, 'saves', (pve.e ->> 'saves')::bigint
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'views', d.views, 'reach', d.reach) order by d.day)
      from daily d
    ), '[]'::jsonb),
    'by_kind', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', k.kind, 'content', k.content, 'views', k.views, 'reach', coalesce(kr.reach, 0),
        'all_time_views', k.all_time_views, 'likes', k.likes, 'comments', k.comments,
        'shares', k.shares, 'saves', k.saves
      ) order by case k.kind
        when 'story' then 1 when 'video' then 2 when 'image' then 3 when 'song' then 4
        when 'text' then 5 when 'link' then 6 else 7 end)
      from kinds k
      left join kind_reach kr on kr.kind = k.kind
    ), '[]'::jsonb)
  ) into v
  from view_stats vs, published pub, period_eng pe, prev_eng pve, all_eng ae;
  return v;
end $$;
revoke all on function public.creator_views_summary(integer) from public, anon;
grant execute on function public.creator_views_summary(integer) to authenticated;

-- Every piece of content with its metrics, newest-period performance first.
create or replace function public.creator_content_list(p_days integer default 30, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 30), 7), 30);
  v jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.period_views desc, t.views desc, t.created_at desc), '[]'::jsonb)
  into v
  from (
    select id, content_type, kind, media_type, caption, created_at, thumbnail_url, artwork_url,
      views, reach, period_views, period_reach, likes, comments, shares, saves
    from public.creator_content_metrics(v_uid, now() - make_interval(days => v_days))
    order by period_views desc, views desc, created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200)
  ) t;
  return v;
end $$;
revoke all on function public.creator_content_list(integer, integer) from public, anon;
grant execute on function public.creator_content_list(integer, integer) to authenticated;

-- One item's full performance, including a zero-filled 30-day view chart.
create or replace function public.creator_content_detail(p_content_type text, p_content_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  if p_content_type is null or p_content_type not in ('post', 'story') then raise exception 'Item not found'; end if;
  if not exists (
    select 1 from public.creator_content_metrics(v_uid, now() - interval '30 days') m
    where m.content_type = p_content_type and m.id = p_content_id
  ) then raise exception 'Item not found'; end if;

  select jsonb_build_object(
    'content_type', m.content_type, 'content_id', m.id, 'kind', m.kind, 'media_type', m.media_type, 'caption', m.caption,
    'created_at', m.created_at, 'thumbnail_url', m.thumbnail_url, 'artwork_url', m.artwork_url,
    'views', m.views, 'reach', m.reach, 'period_views', m.period_views, 'period_reach', m.period_reach,
    'likes', m.likes, 'comments', m.comments, 'shares', m.shares, 'saves', m.saves,
    'daily_views', coalesce((
      select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'views', d.views) order by d.day)
      from (
        select gs::date as day, count(e.id)::int as views
        from generate_series((date_trunc('day', now()) - interval '29 days')::date, now()::date, interval '1 day') gs
        left join public.content_view_events e
          on e.creator_id = v_uid and e.content_type = m.content_type and e.content_id = m.id
         and e.created_at::date = gs::date
        group by gs
      ) d
    ), '[]'::jsonb)
  ) into v
  from public.creator_content_metrics(v_uid, now() - interval '30 days') m
  where m.content_type = p_content_type and m.id = p_content_id;
  return v;
end $$;
revoke all on function public.creator_content_detail(text, uuid) from public, anon;
grant execute on function public.creator_content_detail(text, uuid) to authenticated;

-- 5. Keep the pre-existing dashboard RPCs working on the unified ledger ---------------------
create or replace function public.creator_insights_summary(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 30), 7), 30);
  v_since timestamptz := now() - make_interval(days => v_days);
  s jsonb;
  v jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  s := public.creator_views_summary(v_days);
  select jsonb_build_object(
    'period_days', v_days,
    'total_posts', (select count(*) from public.posts p where p.user_id = v_uid),
    'views', (s -> 'totals' ->> 'views')::bigint,
    'reach', (s -> 'totals' ->> 'reach')::bigint,
    'likes', (s -> 'totals' ->> 'likes')::bigint,
    'comments', (s -> 'totals' ->> 'comments')::bigint,
    'shares', (s -> 'totals' ->> 'shares')::bigint,
    'saves', (s -> 'totals' ->> 'saves')::bigint,
    'all_time_views', (s -> 'all_time' ->> 'views')::bigint,
    'all_time_reach', (s -> 'all_time' ->> 'reach')::bigint,
    'all_time_likes', (s -> 'all_time' ->> 'likes')::bigint,
    'all_time_comments', (s -> 'all_time' ->> 'comments')::bigint,
    'all_time_shares', (s -> 'all_time' ->> 'shares')::bigint,
    'all_time_saves', (s -> 'all_time' ->> 'saves')::bigint,
    'daily_views', s -> 'daily',
    'top_posts', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'caption', t.caption, 'media_type', t.kind,
        'views', t.views, 'likes', t.likes, 'comments', t.comments) order by t.views desc, t.created_at desc)
      from (
        select m.id, m.caption, m.kind, m.views, m.likes, m.comments, m.created_at
        from public.creator_content_metrics(v_uid, v_since) m
        where m.content_type = 'post'
        order by m.views + m.likes * 2 + m.comments * 3 desc, m.created_at desc
        limit 5
      ) t
    ), '[]'::jsonb)
  ) into v;
  return v;
end $$;
revoke all on function public.creator_insights_summary(integer) from public, anon;
grant execute on function public.creator_insights_summary(integer) to authenticated;

create or replace function public.creator_growth_summary(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 7), 7), 30);
  s jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  s := public.creator_views_summary(v_days);
  return jsonb_build_object(
    'current', jsonb_build_object(
      'views', (s -> 'totals' ->> 'views')::bigint, 'reach', (s -> 'totals' ->> 'reach')::bigint,
      'likes', (s -> 'totals' ->> 'likes')::bigint, 'comments', (s -> 'totals' ->> 'comments')::bigint,
      'shares', (s -> 'totals' ->> 'shares')::bigint, 'saves', (s -> 'totals' ->> 'saves')::bigint),
    'previous', jsonb_build_object(
      'views', (s -> 'previous' ->> 'views')::bigint, 'reach', (s -> 'previous' ->> 'reach')::bigint,
      'likes', (s -> 'previous' ->> 'likes')::bigint, 'comments', (s -> 'previous' ->> 'comments')::bigint,
      'shares', (s -> 'previous' ->> 'shares')::bigint, 'saves', (s -> 'previous' ->> 'saves')::bigint)
  );
end $$;
revoke all on function public.creator_growth_summary(integer) from public, anon;
grant execute on function public.creator_growth_summary(integer) to authenticated;

create or replace function public.creator_item_insights(p_post_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  if not exists (select 1 from public.posts p where p.id = p_post_id and p.user_id = v_uid) then
    raise exception 'Item not found';
  end if;
  select jsonb_build_object(
    'post_id', m.id, 'created_at', m.created_at, 'media_type', m.kind, 'caption', left(m.caption, 180),
    'views', m.views, 'reach', m.reach, 'likes', m.likes, 'comments', m.comments,
    'shares', m.shares, 'saves', m.saves,
    'daily_views', coalesce((
      select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'views', d.views) order by d.day)
      from (
        select gs::date as day, count(e.id)::int as views
        from generate_series((date_trunc('day', now()) - interval '29 days')::date, now()::date, interval '1 day') gs
        left join public.content_view_events e
          on e.creator_id = v_uid and e.content_type = 'post' and e.content_id = m.id and e.created_at::date = gs::date
        group by gs
      ) d
    ), '[]'::jsonb)
  ) into v
  from public.creator_content_metrics(v_uid, now() - interval '30 days') m
  where m.content_type = 'post' and m.id = p_post_id;
  return v;
end $$;
revoke all on function public.creator_item_insights(uuid) from public, anon;
grant execute on function public.creator_item_insights(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
