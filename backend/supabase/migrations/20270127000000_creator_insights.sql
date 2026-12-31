-- Creator Insights: unique views with 30-minute cooldown and owner-only aggregates.
create table if not exists public.creator_view_events (
 id bigint generated always as identity primary key, post_id uuid not null references public.posts(id) on delete cascade,
 creator_id uuid not null references public.profiles(id) on delete cascade, viewer_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now()
);
create index if not exists creator_view_events_creator_time_idx on public.creator_view_events(creator_id,created_at desc);
create index if not exists creator_view_events_post_viewer_time_idx on public.creator_view_events(post_id,viewer_id,created_at desc);
alter table public.creator_view_events enable row level security;
drop policy if exists "Creators read own view events" on public.creator_view_events;
create policy "Creators read own view events" on public.creator_view_events for select to authenticated using(creator_id=(select auth.uid()));
revoke all on public.creator_view_events from anon,authenticated; grant select on public.creator_view_events to authenticated;
create table if not exists public.creator_share_events (
 id bigint generated always as identity primary key, post_id uuid not null references public.posts(id) on delete cascade,
 creator_id uuid not null references public.profiles(id) on delete cascade, actor_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now()
);
create index if not exists creator_share_events_creator_time_idx on public.creator_share_events(creator_id,created_at desc);
alter table public.creator_share_events enable row level security;
drop policy if exists "Creators read own share events" on public.creator_share_events;
create policy "Creators read own share events" on public.creator_share_events for select to authenticated using(creator_id=(select auth.uid()));
revoke all on public.creator_share_events from anon,authenticated; grant select on public.creator_share_events to authenticated;
create or replace function public.record_creator_view(p_post_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare v_creator uuid; v_inserted integer;
begin
 if auth.uid() is null then return false; end if;
 select user_id into v_creator from public.posts where id=p_post_id;
 if v_creator is null or v_creator=auth.uid() then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_post_id::text||':'||auth.uid()::text,0));
 if exists(select 1 from public.creator_view_events e where e.post_id=p_post_id and e.viewer_id=auth.uid() and e.created_at>now()-interval '30 minutes') then return false; end if;
 insert into public.creator_view_events(post_id,creator_id,viewer_id) values(p_post_id,v_creator,auth.uid());
 get diagnostics v_inserted=row_count; return v_inserted>0;
end $$;
revoke all on function public.record_creator_view(uuid) from public,anon; grant execute on function public.record_creator_view(uuid) to authenticated;
create or replace function public.record_creator_share(p_post_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare v_creator uuid;
begin
 if auth.uid() is null then return false; end if;
 select user_id into v_creator from public.posts where id=p_post_id;
 if v_creator is null then return false; end if;
 insert into public.creator_share_events(post_id,creator_id,actor_id) values(p_post_id,v_creator,auth.uid()); return true;
end $$;
revoke all on function public.record_creator_share(uuid) from public,anon; grant execute on function public.record_creator_share(uuid) to authenticated;
create or replace function public.creator_item_insights(p_post_id uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_uid uuid:=auth.uid(); v jsonb;
begin
 if v_uid is null then raise exception 'Sign in required'; end if;
 if not exists(select 1 from public.posts where id=p_post_id and user_id=v_uid) then raise exception 'Item not found'; end if;
 select jsonb_build_object('post_id',p.id,'created_at',p.created_at,'media_type',p.media_type,'caption',left(p.caption,180),
 'views',(select count(distinct viewer_id) from public.creator_view_events e where e.post_id=p.id),
 'likes',(select count(*) from public.likes l where l.post_id=p.id),'comments',(select count(*) from public.comments c where c.post_id=p.id),
 'shares',(select count(*) from public.creator_share_events s where s.post_id=p.id),
 'saves',(select count(*) from public.saved_items si where si.item_id=p.id::text and si.item_type in('post','video','spotlight')),
 'daily_views',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'views',d.views) order by d.day) from
 (select date_trunc('day',e.created_at)::date day,count(distinct e.viewer_id)::int views from public.creator_view_events e where e.post_id=p.id and e.created_at>=now()-interval '30 days' group by 1)d),'[]'::jsonb))
 into v from public.posts p where p.id=p_post_id; return v;
end $$;
revoke all on function public.creator_item_insights(uuid) from public,anon; grant execute on function public.creator_item_insights(uuid) to authenticated;
create or replace function public.creator_insights_summary(p_days integer default 30) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_days integer:=least(greatest(coalesce(p_days,30),7),30); v jsonb;
begin
 if v_uid is null then raise exception 'Sign in required'; end if;
 select jsonb_build_object('period_days',v_days,'total_posts',(select count(*) from public.posts p where p.user_id=v_uid),
 'views',(select count(distinct(e.post_id,e.viewer_id)) from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>v_days)),
 'reach',(select count(distinct e.viewer_id) from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>v_days)),
 'likes',(select count(*) from public.likes l join public.posts p on p.id=l.post_id where p.user_id=v_uid and l.created_at>=now()-make_interval(days=>v_days)),
 'comments',(select count(*) from public.comments c join public.posts p on p.id=c.post_id where p.user_id=v_uid and c.created_at>=now()-make_interval(days=>v_days)),
 'shares',(select count(*) from public.creator_share_events s where s.creator_id=v_uid and s.created_at>=now()-make_interval(days=>v_days)),
 'saves',(select count(*) from public.saved_items si where si.user_id<>v_uid and si.item_id in(select p.id::text from public.posts p where p.user_id=v_uid) and si.created_at>=now()-make_interval(days=>v_days)),
 'daily_views',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'views',d.views,'reach',d.reach) order by d.day) from
 (select date_trunc('day',e.created_at)::date day,count(*)::int views,count(distinct e.viewer_id)::int reach from public.creator_view_events e where e.creator_id=v_uid and e.created_at>=now()-make_interval(days=>v_days) group by 1)d),'[]'::jsonb),
 'top_posts',coalesce((select jsonb_agg(to_jsonb(t)) from(select p.id,p.caption,p.media_type,
 (select count(distinct e.viewer_id) from public.creator_view_events e where e.post_id=p.id) views,
 (select count(*) from public.likes l where l.post_id=p.id) likes,(select count(*) from public.comments c where c.post_id=p.id) comments
 from public.posts p where p.user_id=v_uid order by (select count(distinct e.viewer_id) from public.creator_view_events e where e.post_id=p.id)
 +(select count(*) from public.likes l where l.post_id=p.id)*2+(select count(*) from public.comments c where c.post_id=p.id)*3 desc,p.created_at desc limit 5)t),'[]'::jsonb))
 into v; return v;
end $$;
revoke all on function public.creator_insights_summary(integer) from public,anon; grant execute on function public.creator_insights_summary(integer) to authenticated;
notify pgrst,'reload schema';