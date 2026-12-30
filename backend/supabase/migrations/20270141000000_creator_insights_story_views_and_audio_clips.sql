-- Include story views in Creator Insights and permit variable-length post music clips.
-- Story views are one row per viewer/story; post views are cooldown-qualified events.

alter table public.posts drop constraint if exists posts_audio_metadata_check;
alter table public.posts add constraint posts_audio_metadata_check check (
  (
    audio_track_id is null
    and audio_title is null
    and audio_artist is null
    and audio_artwork_url is null
    and audio_stream_url is null
    and audio_clip_start_time is null
    and audio_clip_duration is null
  )
  or (
    audio_track_id is not null
    and audio_title is not null
    and audio_artist is not null
    and audio_stream_url is not null
    and audio_clip_start_time is not null
    and audio_clip_start_time >= 0
    and audio_clip_duration between 1 and 60
  )
);

create index if not exists story_views_viewed_at_story_idx
  on public.story_views(viewed_at desc, story_id);
create index if not exists stories_owner_created_idx
  on public.stories(user_id, created_at desc);

create or replace function public.creator_insights_summary(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 30), 7), 30);
  v jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;

  select jsonb_build_object(
    'period_days', v_days,
    'total_posts', (select count(*) from public.posts p where p.user_id = v_uid),
    'views',
      (select count(*) from public.creator_view_events e
       where e.creator_id = v_uid and e.created_at >= now() - make_interval(days => v_days))
      + (select count(*) from public.story_views sv join public.stories s on s.id = sv.story_id
         where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => v_days)),
    'story_views',
      (select count(*) from public.story_views sv join public.stories s on s.id = sv.story_id
       where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => v_days)),
    'reach',
      (select count(distinct e.viewer_id) from (
        select v.viewer_id from public.creator_view_events v
        where v.creator_id = v_uid and v.created_at >= now() - make_interval(days => v_days)
        union
        select sv.viewer_id from public.story_views sv join public.stories s on s.id = sv.story_id
        where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => v_days)
      ) e),
    'likes', (select count(*) from public.likes l join public.posts p on p.id = l.post_id
              where p.user_id = v_uid and l.created_at >= now() - make_interval(days => v_days)),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
                 where p.user_id = v_uid and c.created_at >= now() - make_interval(days => v_days)),
    'shares', (select count(*) from public.creator_share_events s
               where s.creator_id = v_uid and s.created_at >= now() - make_interval(days => v_days)),
    'saves',
      (select count(*) from public.saved_items si where si.user_id <> v_uid
       and si.item_id in (select p.id::text from public.posts p where p.user_id = v_uid)
       and si.created_at >= now() - make_interval(days => v_days))
      + (select count(*) from public.saved_posts sp join public.posts p on p.id = sp.post_id
         where p.user_id = v_uid and sp.user_id <> v_uid
         and sp.created_at >= now() - make_interval(days => v_days)),
    'all_time_views',
      (select count(*) from public.creator_view_events e where e.creator_id = v_uid)
      + (select count(*) from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid),
    'all_time_story_views',
      (select count(*) from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid),
    'all_time_reach',
      (select count(distinct e.viewer_id) from (
        select v.viewer_id from public.creator_view_events v where v.creator_id = v_uid
        union
        select sv.viewer_id from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid
      ) e),
    'all_time_likes', (select count(*) from public.likes l join public.posts p on p.id = l.post_id where p.user_id = v_uid),
    'all_time_comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id where p.user_id = v_uid),
    'all_time_shares', (select count(*) from public.creator_share_events s where s.creator_id = v_uid),
    'all_time_saves',
      (select count(*) from public.saved_items si where si.user_id <> v_uid
       and si.item_id in (select p.id::text from public.posts p where p.user_id = v_uid))
      + (select count(*) from public.saved_posts sp join public.posts p on p.id = sp.post_id
         where p.user_id = v_uid and sp.user_id <> v_uid),
    'daily_views',
      coalesce((
        select jsonb_agg(jsonb_build_object('day', d.day, 'views', d.views, 'reach', d.reach) order by d.day)
        from (
          select date_trunc('day', e.viewed_at)::date as day, count(*)::int as views,
                 count(distinct e.viewer_id)::int as reach
          from (
            select v.viewer_id, v.created_at as viewed_at from public.creator_view_events v
            where v.creator_id = v_uid and v.created_at >= now() - make_interval(days => v_days)
            union all
            select sv.viewer_id, sv.viewed_at from public.story_views sv
            join public.stories s on s.id = sv.story_id
            where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => v_days)
          ) e group by 1
        ) d
      ), '[]'::jsonb),
    'top_posts',
      coalesce((
        select jsonb_agg(to_jsonb(t)) from (
          select p.id, p.caption, p.media_type,
            (select count(*) from public.creator_view_events e where e.post_id = p.id) as views,
            (select count(*) from public.likes l where l.post_id = p.id) as likes,
            (select count(*) from public.comments c where c.post_id = p.id) as comments
          from public.posts p where p.user_id = v_uid
          order by (select count(*) from public.creator_view_events e where e.post_id = p.id)
            + (select count(*) from public.likes l where l.post_id = p.id) * 2
            + (select count(*) from public.comments c where c.post_id = p.id) * 3 desc,
            p.created_at desc limit 5
        ) t
      ), '[]'::jsonb),
    'top_stories',
      coalesce((
        select jsonb_agg(to_jsonb(t)) from (
          select s.id, s.caption, s.media_type,
            (select count(*) from public.story_views sv where sv.story_id = s.id) as views
          from public.stories s where s.user_id = v_uid
          order by (select count(*) from public.story_views sv where sv.story_id = s.id) desc,
                   s.created_at desc limit 5
        ) t
      ), '[]'::jsonb)
  ) into v;
  return v;
end $$;

create or replace function public.creator_growth_summary(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 7), 7), 30);
  v jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  select jsonb_build_object(
    'current', jsonb_build_object(
      'views',
        (select count(*) from public.creator_view_events e where e.creator_id = v_uid and e.created_at >= now() - make_interval(days => v_days))
        + (select count(*) from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => v_days)),
      'story_views', (select count(*) from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => v_days)),
      'reach',
        (select count(distinct e.viewer_id) from (
          select v.viewer_id from public.creator_view_events v where v.creator_id = v_uid and v.created_at >= now() - make_interval(days => v_days)
          union
          select sv.viewer_id from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => v_days)
        ) e),
      'likes', (select count(*) from public.likes l join public.posts p on p.id = l.post_id where p.user_id = v_uid and l.created_at >= now() - make_interval(days => v_days)),
      'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id where p.user_id = v_uid and c.created_at >= now() - make_interval(days => v_days)),
      'shares', (select count(*) from public.creator_share_events s where s.creator_id = v_uid and s.created_at >= now() - make_interval(days => v_days))
    ),
    'previous', jsonb_build_object(
      'views',
        (select count(*) from public.creator_view_events e where e.creator_id = v_uid and e.created_at >= now() - make_interval(days => 2 * v_days) and e.created_at < now() - make_interval(days => v_days))
        + (select count(*) from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => 2 * v_days) and sv.viewed_at < now() - make_interval(days => v_days)),
      'story_views', (select count(*) from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => 2 * v_days) and sv.viewed_at < now() - make_interval(days => v_days)),
      'reach',
        (select count(distinct e.viewer_id) from (
          select v.viewer_id from public.creator_view_events v where v.creator_id = v_uid and v.created_at >= now() - make_interval(days => 2 * v_days) and v.created_at < now() - make_interval(days => v_days)
          union
          select sv.viewer_id from public.story_views sv join public.stories s on s.id = sv.story_id where s.user_id = v_uid and sv.viewed_at >= now() - make_interval(days => 2 * v_days) and sv.viewed_at < now() - make_interval(days => v_days)
        ) e),
      'likes', (select count(*) from public.likes l join public.posts p on p.id = l.post_id where p.user_id = v_uid and l.created_at >= now() - make_interval(days => 2 * v_days) and l.created_at < now() - make_interval(days => v_days)),
      'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id where p.user_id = v_uid and c.created_at >= now() - make_interval(days => 2 * v_days) and c.created_at < now() - make_interval(days => v_days)),
      'shares', (select count(*) from public.creator_share_events s where s.creator_id = v_uid and s.created_at >= now() - make_interval(days => 2 * v_days) and s.created_at < now() - make_interval(days => v_days))
    )
  ) into v;
  return v;
end $$;

revoke all on function public.creator_insights_summary(integer) from public, anon;
grant execute on function public.creator_insights_summary(integer) to authenticated;
revoke all on function public.creator_growth_summary(integer) from public, anon;
grant execute on function public.creator_growth_summary(integer) to authenticated;

notify pgrst, 'reload schema';
