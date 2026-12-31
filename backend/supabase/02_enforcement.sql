-- Strikes (server only). Strike 3 = 15-day review hold.
create or replace function public.record_violation(p_user uuid, p_category text, p_severity text,
  p_summary text, p_table text, p_source uuid) returns int
language plpgsql security definer set search_path='' as $$
declare n int;
begin
  perform 1 from public.profiles where id=p_user for update;
  if not found then return 0; end if;
  if p_source is not null and exists(select 1 from public.user_violations
     where source_table=p_table and source_id=p_source) then return 0; end if;
  select least(count(*)+1,3) into n from public.user_violations where user_id=p_user and review_status<>'dismissed';
  insert into public.user_violations(user_id,category,severity,strike_number,summary,source_table,source_id)
    values(p_user,p_category,p_severity,n,p_summary,p_table,p_source);
  update public.profiles set warning_count=greatest(warning_count,n),
    account_status=case when (n=3 or p_severity='critical') and account_status='active' then 'suspended_review' else account_status end,
    suspended_until=case when (n=3 or p_severity='critical') and account_status='active' then now()+interval '15 days' else suspended_until end
    where id=p_user;
  return n;
end $$;

-- Human decision. Restore keeps one strike on record.
create or replace function public.review_suspension(p_user uuid, p_ban boolean, p_note text) returns void
language plpgsql security definer set search_path='' as $$
begin
  update public.profiles set account_status=case when p_ban then 'banned_forever' else 'active' end,
    warning_count=case when p_ban then warning_count else 1 end, suspended_until=null, moderation_note=p_note
    where id=p_user and account_status='suspended_review';
  if not found then raise exception 'not_under_review'; end if;
  update public.user_violations set review_status=case when p_ban then 'confirmed' else 'dismissed' end,
    reviewed_at=now(), review_note=p_note where user_id=p_user and review_status='pending'
    and (p_ban or id <> (select id from public.user_violations where user_id=p_user order by created_at limit 1));
end $$;

create or replace function public.claim_moderation_jobs(p_limit int) returns setof public.moderation_queue
language sql security definer set search_path='' as $$
  update public.moderation_queue q set status='processing', attempts=attempts+1, available_at=now()+interval '1 minute'
  where q.id in (select id from public.moderation_queue
    where status in ('pending','failed','processing') and available_at<=now() and attempts<5
    order by id limit p_limit for update skip locked)
  returning q.*
$$;

revoke execute on function public.record_violation(uuid,text,text,text,text,uuid),
  public.review_suspension(uuid,boolean,text), public.claim_moderation_jobs(int) from public, anon, authenticated;
grant execute on function public.record_violation(uuid,text,text,text,text,uuid),
  public.review_suspension(uuid,boolean,text), public.claim_moderation_jobs(int) to service_role;

-- For the locked screen.
create or replace function public.my_account_status() returns table(status text, until timestamptz)
language sql stable security definer set search_path='' as $$
  select account_status, suspended_until from public.profiles where id=auth.uid() $$;
revoke execute on function public.my_account_status() from public, anon;
grant execute on function public.my_account_status() to authenticated;

-- Users cannot approve their own posts.
create or replace function public.protect_moderation_status() returns trigger language plpgsql set search_path='' as $$
begin
  if current_user in ('anon','authenticated') and new.moderation_status is distinct from old.moderation_status then
    raise exception using errcode='42501', message='moderation_status_managed_by_server';
  end if;
  return new;
end $$;
drop trigger if exists posts_protect_moderation on public.posts;
create trigger posts_protect_moderation before update on public.posts
  for each row execute function public.protect_moderation_status();

-- Follow cap: rejected attempts no longer extend the 24h window.
create or replace function public.enforce_rolling_follow_limit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.follower_id=new.following_id then raise exception using errcode='23514', message='cannot_follow_self'; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.follower_id::text,781923));
  if (select count(*) from public.follow_action_events where follower_id=new.follower_id
      and created_at>now()-interval '24 hours') >= 10 then
    insert into public.notifications(recipient_id,type,category,title,body,priority,target_url)
      values(new.follower_id,'follow_limit','system','Daily follow limit reached',
      'You are not allowed to follow more than 10 users per day.','high','#/notifications');
    return null;
  end if;
  insert into public.follow_action_events(follower_id,following_id) values(new.follower_id,new.following_id);
  return new;
end $$;

-- Requested strike-3 wording.
do $do$ declare d text; begin
  d := pg_get_functiondef('public.notify_user_violation()'::regprocedure);
  execute replace(d,'Your account is suspended and under review for 15 days.',
    'Your account is suspended and under review. Please wait 15 days for a final decision.');
end $do$;

insert into storage.buckets(id,name,public) values('quarantine','quarantine',false) on conflict (id) do nothing;
