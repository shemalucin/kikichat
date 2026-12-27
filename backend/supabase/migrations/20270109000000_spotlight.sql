-- Returns only ids and counts. Posts are then read through their own row security.
create or replace function public.spotlight_reels(p_sort text default 'all', p_source text default 'all', p_limit int default 24, p_offset int default 0)
returns table (post_id uuid, views bigint)
language sql stable security definer set search_path = '' as $$
  with reels as (
    select p.id, p.user_id, p.created_at,
      case when p.media_type = 'video' then 'upload'
           when p.external_url ~* '(youtube\.com|youtu\.be)' then 'youtube'
           when p.external_url ~* 'vimeo\.com' then 'vimeo'
           else 'link' end as source
    from public.posts p
    where auth.uid() is not null and ((p.media_type = 'video' and p.media_url is not null)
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
$$;
revoke all on function public.spotlight_reels(text, text, int, int) from public, anon;
grant execute on function public.spotlight_reels(text, text, int, int) to authenticated;

-- Lets new uploads reach open Spotlight pages instantly.
do $$ begin
  alter publication supabase_realtime add table public.posts;
exception when duplicate_object or undefined_object then null;
end $$;
notify pgrst, 'reload schema';
