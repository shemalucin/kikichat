create or replace function public.creator_growth_summary(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid:=auth.uid(); v_days integer:=least(greatest(coalesce(p_days,7),7),30); v jsonb;
begin
 if v_uid is null then raise exception 'Sign in required'; end if;
 select jsonb_build_object(
 'current',jsonb_build_object(
  'views',(select count(distinct(e.post_id,e.viewer_id)) from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>v_days)),
  'reach',(select count(distinct e.viewer_id) from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>v_days)),
  'likes',(select count(*) from public.likes l join public.posts p on p.id=l.post_id where p.user_id=v_uid and l.created_at>=now()-make_interval(days=>v_days)),
  'comments',(select count(*) from public.comments c join public.posts p on p.id=c.post_id where p.user_id=v_uid and c.created_at>=now()-make_interval(days=>v_days)),
  'shares',(select count(*) from public.creator_share_events s where s.creator_id=v_uid and s.created_at>=now()-make_interval(days=>v_days))),
 'previous',jsonb_build_object(
  'views',(select count(distinct(e.post_id,e.viewer_id)) from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>2*v_days) and e.created_at<now()-make_interval(days=>v_days)),
  'reach',(select count(distinct e.viewer_id) from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>2*v_days) and e.created_at<now()-make_interval(days=>v_days)),
  'likes',(select count(*) from public.likes l join public.posts p on p.id=l.post_id where p.user_id=v_uid and l.created_at>=now()-make_interval(days=>2*v_days) and l.created_at<now()-make_interval(days=>v_days)),
  'comments',(select count(*) from public.comments c join public.posts p on p.id=c.post_id where p.user_id=v_uid and c.created_at>=now()-make_interval(days=>2*v_days) and c.created_at<now()-make_interval(days=>v_days)),
  'shares',(select count(*) from public.creator_share_events s where s.creator_id=v_uid and s.created_at>=now()-make_interval(days=>2*v_days) and s.created_at<now()-make_interval(days=>v_days)))
 ) into v; return v;
end $$;
revoke all on function public.creator_growth_summary(integer) from public,anon;
grant execute on function public.creator_growth_summary(integer) to authenticated;