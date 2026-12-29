begin;
alter table public.content_drafts
  add column if not exists target_type text not null default 'post',
  add column if not exists media_url text,
  add column if not exists media_urls text[],
  add column if not exists background_style text not null default 'cyber_dark',
  add column if not exists audience text not null default 'followers',
  add column if not exists published_story_id uuid;
alter table public.content_drafts drop constraint if exists content_drafts_target_type_check;
alter table public.content_drafts add constraint content_drafts_target_type_check check(target_type in ('post','story'));
alter table public.content_drafts drop constraint if exists content_drafts_audience_check;
alter table public.content_drafts add constraint content_drafts_audience_check check(audience in ('followers','close_friends'));
alter table public.content_drafts drop constraint if exists content_drafts_media_type_check;
alter table public.content_drafts add constraint content_drafts_media_type_check check(media_type in ('text','image','video','link'));
alter table public.stories add column if not exists draft_id uuid unique references public.content_drafts(id) on delete set null;
do $ begin
  if not exists(select 1 from pg_constraint where conname='content_drafts_published_story_id_fkey') then
    alter table public.content_drafts add constraint content_drafts_published_story_id_fkey foreign key(published_story_id) references public.stories(id) on delete set null;
  end if;
end $;
create index if not exists content_drafts_target_due_idx on public.content_drafts(target_type,scheduled_at) where status in ('scheduled','publishing');
drop function if exists public.claim_due_content_drafts();
create function public.claim_due_content_drafts()
returns table(id uuid,user_id uuid,caption text,media_type text,target_type text,media_url text,media_urls text[],external_url text,background_style text,audience text)
language plpgsql security definer set search_path=''
as $$
begin
 return query
 with due as (
   select d.id from public.content_drafts d
   where (d.status='scheduled' and d.scheduled_at<=now())
      or (d.status='publishing' and d.updated_at<now()-interval '10 minutes')
   order by d.scheduled_at nulls first
   limit 20 for update skip locked
 )
 update public.content_drafts d
 set status='publishing',updated_at=now(),last_error=null
 from due
 where d.id=due.id
 returning d.id,d.user_id,d.caption,d.media_type,d.target_type,d.media_url,d.media_urls,d.external_url,d.background_style,d.audience;
end $$;
revoke all on function public.claim_due_content_drafts() from public,anon,authenticated;
grant execute on function public.claim_due_content_drafts() to service_role;
notify pgrst,'reload schema';
commit;