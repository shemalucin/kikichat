begin;
alter table public.content_drafts drop constraint if exists content_drafts_status_check;
alter table public.content_drafts add constraint content_drafts_status_check
  check(status in ('draft','scheduled','publishing','published','failed'));
alter table public.content_drafts add column if not exists scheduled_at timestamptz;
alter table public.content_drafts add column if not exists published_post_id uuid references public.posts(id) on delete set null;
alter table public.content_drafts add column if not exists last_error text;
alter table public.posts add column if not exists draft_id uuid unique references public.content_drafts(id) on delete set null;
create index if not exists content_drafts_due_idx on public.content_drafts(scheduled_at,updated_at) where status in ('scheduled','publishing');
create or replace function public.claim_due_content_drafts()
returns table(id uuid,user_id uuid,caption text)
language plpgsql security definer set search_path=''
as $$
begin
  return query
  with due as (
    select d.id from public.content_drafts d
    where (d.status='scheduled' and d.scheduled_at<=now())
       or (d.status='publishing' and d.updated_at<now()-interval '10 minutes')
    order by d.scheduled_at nulls first
    limit 20
    for update skip locked
  )
  update public.content_drafts d
  set status='publishing',updated_at=now(),last_error=null
  from due
  where d.id=due.id
  returning d.id,d.user_id,d.caption;
end $$;
revoke all on function public.claim_due_content_drafts() from public,anon,authenticated;
grant execute on function public.claim_due_content_drafts() to service_role;
commit;