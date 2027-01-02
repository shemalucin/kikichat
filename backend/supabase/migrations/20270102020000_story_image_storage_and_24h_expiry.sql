begin;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'stories-media-private',
  'stories-media-private',
  false,
  26214400,
  array['image/jpeg','image/png','image/webp']::text[]
)
on conflict (id) do update
set public=false, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists stories_private_owner_insert on storage.objects;
create policy stories_private_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id='stories-media-private'
  and (storage.foldername(name))[1]=(select auth.uid())::text
);

drop policy if exists stories_private_owner_delete on storage.objects;
create policy stories_private_owner_delete on storage.objects
for delete to authenticated
using (
  bucket_id='stories-media-private'
  and (storage.foldername(name))[1]=(select auth.uid())::text
);

drop policy if exists stories_private_authorized_read on storage.objects;
create policy stories_private_authorized_read on storage.objects
for select to authenticated
using (
  bucket_id='stories-media-private'
  and (
    exists (
      select 1 from public.stories s
      where s.media_url='storage://stories-media-private/' || name
        and s.moderation_status='approved'
        and s.expires_at>now()
        and public.can_see_story(s.user_id,s.audience)
    )
    or exists (
      select 1 from public.content_drafts d
      where d.user_id=(select auth.uid())
        and d.target_type='story'
        and (
          d.media_url='storage://stories-media-private/' || name
          or 'storage://stories-media-private/' || name = any(coalesce(d.media_urls,array[]::text[]))
        )
    )
  )
);

create table if not exists public.expired_story_media_cleanup (
  story_id uuid primary key,
  user_id uuid not null,
  media_url text not null,
  created_at timestamptz not null default now()
);
alter table public.expired_story_media_cleanup enable row level security;
revoke all on public.expired_story_media_cleanup from public,anon,authenticated;
grant all on public.expired_story_media_cleanup to service_role;

create or replace function public.cleanup_expired_stories()
returns integer
language plpgsql
security definer
set search_path=''
as $function$
declare removed_count integer := 0;
begin
  insert into public.expired_story_media_cleanup(story_id,user_id,media_url)
  select s.id,s.user_id,s.media_url
  from public.stories s
  where s.expires_at<=now() and s.media_url is not null
  on conflict (story_id) do nothing;

  delete from public.stories s where s.expires_at<=now();
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$function$;
revoke all on function public.cleanup_expired_stories() from public,anon,authenticated;
grant execute on function public.cleanup_expired_stories() to service_role;

create index if not exists expired_story_media_cleanup_created_idx
  on public.expired_story_media_cleanup(created_at);

create extension if not exists pg_cron;

do $schedule$
declare existing_job bigint;
begin
  select jobid into existing_job from cron.job where jobname='kikichat-expire-stories';
  if existing_job is not null then
    perform cron.unschedule(existing_job);
  end if;
  perform cron.schedule(
    'kikichat-expire-stories',
    '*/5 * * * *',
    'select public.cleanup_expired_stories();'
  );
end;
$schedule$;

notify pgrst,'reload schema';
commit;
