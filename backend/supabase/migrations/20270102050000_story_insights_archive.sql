-- Preserve story analytics before the 24-hour cleanup removes the public story.
-- Public visibility still ends at expires_at; only the owner can read this archive.
create table if not exists public.story_insights_archive (
  story_id uuid primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null,
  expired_at timestamptz not null,
  media_type text not null,
  caption text not null default '',
  view_count integer not null default 0,
  like_count integer not null default 0,
  comment_count integer not null default 0,
  viewers jsonb not null default '[]'::jsonb,
  likes jsonb not null default '[]'::jsonb,
  comments jsonb not null default '[]'::jsonb,
  archived_at timestamptz not null default now()
);
create index if not exists story_insights_archive_owner_time_idx
  on public.story_insights_archive(owner_id, created_at desc);
alter table public.story_insights_archive enable row level security;
drop policy if exists story_insights_archive_owner_read on public.story_insights_archive;
create policy story_insights_archive_owner_read on public.story_insights_archive
  for select to authenticated using (owner_id = (select auth.uid()));
revoke all on public.story_insights_archive from public, anon;
grant select on public.story_insights_archive to authenticated;

-- Keep the existing five-minute cleanup schedule and media-cleanup queue, but
-- snapshot all analytics before deleting the expired story (and its child rows).
create or replace function public.cleanup_expired_stories()
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare removed_count integer := 0;
begin
  insert into public.expired_story_media_cleanup(story_id,user_id,media_url)
  select s.id,s.user_id,s.media_url
  from public.stories s
  where s.expires_at <= now() and s.media_url is not null
  on conflict (story_id) do nothing;

  insert into public.story_insights_archive (
    story_id, owner_id, created_at, expired_at, media_type, caption,
    view_count, like_count, comment_count, viewers, likes, comments
  )
  select
    s.id, s.user_id, s.created_at, s.expires_at, s.media_type,
    coalesce(s.caption, ''),
    (select count(*)::integer from public.story_views v where v.story_id=s.id),
    (select count(*)::integer from public.story_likes l where l.story_id=s.id),
    (select count(*)::integer from public.story_comments c where c.story_id=s.id),
    coalesce((select jsonb_agg(jsonb_build_object('viewer_id',v.viewer_id,'viewed_at',v.viewed_at) order by v.viewed_at) from public.story_views v where v.story_id=s.id),'[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('user_id',l.user_id) order by l.user_id) from public.story_likes l where l.story_id=s.id),'[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'user_id',c.user_id,'body',c.body,'created_at',c.created_at) order by c.created_at) from public.story_comments c where c.story_id=s.id),'[]'::jsonb)
  from public.stories s
  where s.expires_at <= now()
  on conflict (story_id) do nothing;

  delete from public.stories s where s.expires_at <= now();
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$function$;
revoke all on function public.cleanup_expired_stories() from public, anon, authenticated;
grant execute on function public.cleanup_expired_stories() to service_role;
notify pgrst, 'reload schema';
