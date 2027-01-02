-- Scope social discovery RPCs to the current user, exclude hidden/private or
-- unapproved content, and prevent blocked or non-mutual relationships being
-- inferred from the helper RPC.
create or replace function public.is_mutual(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = 'pg_catalog', 'public', 'pg_temp'
as $function$
  select auth.uid() is not null
    and auth.uid() in (a, b)
    and a <> b
    and not exists (
      select 1 from public.blocks
      where (blocker_id = a and blocked_id = b)
         or (blocker_id = b and blocked_id = a)
    )
    and exists(select 1 from public.follows where follower_id = a and following_id = b)
    and exists(select 1 from public.follows where follower_id = b and following_id = a)
$function$;

create or replace function public.trending_posts(p_limit integer default 5, p_videos_only boolean default false)
returns table(post_id uuid, views bigint, likes bigint, comments bigint, score double precision)
language sql
stable
security definer
set search_path = ''
as $function$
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
    where auth.uid() is not null
      and p.moderation_status = 'approved'
      and exists (
        select 1 from public.profiles owner_profile
        where owner_profile.id = p.user_id and owner_profile.account_status = 'active'
      )
      and not public.hidden_from_me(p.user_id)
      and (
        not coalesce((select s.private_account from public.user_settings s where s.user_id = p.user_id), false)
        or p.user_id = auth.uid()
        or exists(select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = p.user_id)
      )
      and (p.media_url is not null or p.external_url is not null)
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
$function$;

create or replace function public.spotlight_reels(p_sort text default 'all', p_source text default 'all', p_limit integer default 24, p_offset integer default 0)
returns table(post_id uuid, views bigint)
language sql
stable
security definer
set search_path = ''
as $function$
  with reels as (
    select p.id, p.user_id, p.created_at,
      case when p.media_type = 'video' then 'upload'
           when p.external_url ~* '(youtube\.com|youtu\.be)' then 'youtube'
           when p.external_url ~* 'vimeo\.com' then 'vimeo'
           else 'link' end as source
    from public.posts p
    where auth.uid() is not null
      and p.moderation_status = 'approved'
      and exists (
        select 1 from public.profiles owner_profile
        where owner_profile.id = p.user_id and owner_profile.account_status = 'active'
      )
      and not public.hidden_from_me(p.user_id)
      and (
        not coalesce((select s.private_account from public.user_settings s where s.user_id = p.user_id), false)
        or p.user_id = auth.uid()
        or exists(select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = p.user_id)
      )
      and ((p.media_type = 'video' and p.media_url is not null)
        or (p.media_type = 'link' and p.external_url ~* '(youtube\.com/(watch|shorts|embed|live)|youtu\.be/|vimeo\.com/[0-9]|\.(mp4|webm)(\?|$))'))
  ), activity as (
    select v.post_id, v.user_id, 1 as points, v.created_at from public.post_views v
    union all select l.post_id, l.user_id, 3, l.created_at from public.likes l
    union all select c.post_id, c.user_id, 4, c.created_at from public.comments c
  ), totals as (
    select r.id, r.created_at,
      (select count(*) from public.post_views v where v.post_id = r.id) as views,
      coalesce(sum(a.points), 0) as total,
      coalesce(sum(a.points) filter (where a.created_at > now() - interval '48 hours'), 0) as recent
    from reels r left join activity a on a.post_id = r.id and a.user_id <> r.user_id
    where p_source = 'all' or r.source = p_source
    group by r.id, r.created_at
  )
  select t.id, t.views from totals t
  order by case p_sort
      when 'popular' then t.total::double precision
      when 'trending' then t.recent::double precision
      when 'latest' then 0
      else (1 + t.total) / power(extract(epoch from now() - t.created_at) / 86400 + 1, 0.8)
    end desc, t.created_at desc, t.id
  limit least(greatest(p_limit, 1), 48) offset greatest(p_offset, 0);
$function$;
