-- Expand creator analytics with lifetime totals and Realtime notifications.
create or replace function public.creator_insights_summary(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid:=auth.uid(); v_days integer:=least(greatest(coalesce(p_days,30),7),30); v jsonb;
begin
 if v_uid is null then raise exception 'Sign in required'; end if;
 select jsonb_build_object(
  'period_days',v_days,'total_posts',(select count(*) from public.posts p where p.user_id=v_uid),
  'views',(select count(distinct(e.post_id,e.viewer_id)) from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>v_days)),
  'reach',(select count(distinct e.viewer_id) from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>v_days)),
  'likes',(select count(*) from public.likes l join public.posts p on p.id=l.post_id where p.user_id=v_uid and l.created_at>=now()-make_interval(days=>v_days)),
  'comments',(select count(*) from public.comments c join public.posts p on p.id=c.post_id where p.user_id=v_uid and c.created_at>=now()-make_interval(days=>v_days)),
  'shares',(select count(*) from public.creator_share_events s where s.creator_id=v_uid and s.created_at>=now()-make_interval(days=>v_days)),
  'saves',(select count(*) from public.saved_items si where si.user_id<>v_uid and si.item_id in(select p.id::text from public.posts p where p.user_id=v_uid) and si.created_at>=now()-make_interval(days=>v_days))
    +(select count(*) from public.saved_posts sp join public.posts p on p.id=sp.post_id where p.user_id=v_uid and sp.user_id<>v_uid and sp.created_at>=now()-make_interval(days=>v_days)),
  'all_time_views',(select count(distinct(e.post_id,e.viewer_id)) from public.creator_view_events e where e.creator_id=v_uid),
  'all_time_reach',(select count(distinct e.viewer_id) from public.creator_view_events e where e.creator_id=v_uid),
  'all_time_likes',(select count(*) from public.likes l join public.posts p on p.id=l.post_id where p.user_id=v_uid),
  'all_time_comments',(select count(*) from public.comments c join public.posts p on p.id=c.post_id where p.user_id=v_uid),
  'all_time_shares',(select count(*) from public.creator_share_events s where s.creator_id=v_uid),
  'all_time_saves',(select count(*) from public.saved_items si where si.user_id<>v_uid and si.item_id in(select p.id::text from public.posts p where p.user_id=v_uid))
    +(select count(*) from public.saved_posts sp join public.posts p on p.id=sp.post_id where p.user_id=v_uid and sp.user_id<>v_uid),
  'daily_views',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'views',d.views,'reach',d.reach) order by d.day) from
    (select date_trunc('day',e.created_at)::date as day,count(distinct(e.post_id,e.viewer_id))::int as views,count(distinct e.viewer_id)::int as reach
     from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>v_days) group by 1)d),'[]'::jsonb),
  'top_posts',coalesce((select jsonb_agg(to_jsonb(t)) from(
    select p.id,p.caption,p.media_type,
      (select count(distinct e.viewer_id) from public.creator_view_events e where e.post_id=p.id) as views,
      (select count(*) from public.likes l where l.post_id=p.id) as likes,
      (select count(*) from public.comments c where c.post_id=p.id) as comments
    from public.posts p where p.user_id=v_uid
    order by (select count(distinct e.viewer_id) from public.creator_view_events e where e.post_id=p.id)
      +(select count(*) from public.likes l where l.post_id=p.id)*2
      +(select count(*) from public.comments c where c.post_id=p.id)*3 desc,p.created_at desc limit 5)t),'[]'::jsonb))
 into v; return v;
end $$;
revoke all on function public.creator_insights_summary(integer) from public,anon;
grant execute on function public.creator_insights_summary(integer) to authenticated;
grant select on public.creator_view_events, public.creator_share_events to authenticated;
do $$
begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='creator_view_events') then
  alter publication supabase_realtime add table public.creator_view_events;
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='creator_share_events') then
  alter publication supabase_realtime add table public.creator_share_events;
 end if;
end $$;