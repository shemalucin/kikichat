alter table public.profiles add column if not exists restored_at timestamptz;

create or replace function public.protect_account_safety_fields() returns trigger language plpgsql set search_path='' as $$
begin
  if current_user in ('anon','authenticated') and (new.account_status,new.warning_count,new.suspended_until,new.moderation_note,new.restored_at)
     is distinct from (old.account_status,old.warning_count,old.suspended_until,old.moderation_note,old.restored_at) then
    raise exception using errcode='42501', message='account_safety_fields_managed_by_server';
  end if;
  return new;
end $$;

do $do$ declare c text; begin
  for c in select conname from pg_constraint where conrelid='public.user_ai_companions'::regclass
    and contype='c' and pg_get_constraintdef(oid) like '%ai_name%' loop
    execute format('alter table public.user_ai_companions drop constraint %I', c);
  end loop;
end $do$;
alter table public.user_ai_companions add constraint user_ai_companions_name_len check (char_length(btrim(ai_name)) between 2 and 30);

create or replace function public.enforce_rolling_follow_limit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.follower_id=new.following_id then raise exception using errcode='23514', message='cannot_follow_self'; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.follower_id::text,781923));
  if (select count(*) from public.follow_action_events where follower_id=new.follower_id
      and created_at>now()-interval '24 hours') >= 10 then
    raise exception using errcode='P0001', message='DAILY_FOLLOW_LIMIT_EXCEEDED';
  end if;
  insert into public.follow_action_events(follower_id,following_id) values(new.follower_id,new.following_id);
  return new;
end $$;

create or replace function public.record_violation(p_user uuid, p_category text, p_severity text,
  p_summary text, p_table text, p_source uuid) returns int
language plpgsql security definer set search_path='' as $$
declare n int; r timestamptz; next_status text;
begin
  select restored_at into r from public.profiles where id=p_user for update;
  if not found then return 0; end if;
  if p_source is not null and exists(select 1 from public.user_violations
     where source_table=p_table and source_id=p_source) then return 0; end if;
  select least(count(*)+1,3) into n from public.user_violations where user_id=p_user and review_status<>'dismissed';
  if r is not null then n := 3; next_status := 'banned_forever';
  elsif n=3 or p_severity='critical' then next_status := 'suspended_review'; end if;
  insert into public.user_violations(user_id,category,severity,strike_number,summary,source_table,source_id)
    values(p_user,p_category,p_severity,n,p_summary,p_table,p_source);
  update public.profiles set warning_count=greatest(warning_count,n),
    account_status=case when account_status='banned_forever' then account_status else coalesce(next_status,account_status) end,
    suspended_until=case when next_status='suspended_review' and account_status='active' then now()+interval '15 days'
      when next_status='banned_forever' then null else suspended_until end
    where id=p_user;
  return n;
end $$;

create or replace function public.review_suspension(p_user uuid, p_ban boolean, p_note text) returns void
language plpgsql security definer set search_path='' as $$
begin
  update public.profiles set account_status=case when p_ban then 'banned_forever' else 'active' end,
    warning_count=case when p_ban then warning_count else 2 end, restored_at=case when p_ban then restored_at else now() end,
    suspended_until=null, moderation_note=p_note where id=p_user and account_status='suspended_review';
  if not found then raise exception 'not_under_review'; end if;
  update public.user_violations set review_status=case when p_ban then 'confirmed' else 'dismissed' end,
    reviewed_at=now(), review_note=p_note where user_id=p_user and review_status='pending'
    and (p_ban or id not in (select id from public.user_violations where user_id=p_user order by created_at limit 2));
  if not p_ban then
    insert into public.notifications(recipient_id,type,category,title,body,priority,target_url)
    values(p_user,'moderation_restored','system','Account restored','Your 15-day review is complete. Your account has been restored with a permanent warning on your record. Any future violation will result in an immediate permanent ban.','high','#/notifications');
  end if;
end $$;
-- review_suspension now sends its own message.
drop trigger if exists account_restoration_notification on public.profiles;

-- Auto-forgive only medium or lower cases after the hold. Severe ones wait for a person.
create or replace function public.evaluate_suspensions() returns int
language plpgsql security definer set search_path='' as $$
declare u uuid; k int := 0;
begin
  for u in select p.id from public.profiles p where p.account_status='suspended_review' and p.suspended_until<=now()
    and not exists(select 1 from public.user_violations v where v.user_id=p.id and v.review_status='pending' and v.severity in ('high','critical'))
  loop perform public.review_suspension(u,false,'auto: hold completed'); k := k+1; end loop;
  return k;
end $$;
revoke execute on function public.evaluate_suspensions() from public, anon, authenticated;
grant execute on function public.evaluate_suspensions() to service_role;

create or replace function public.notify_user_violation() returns trigger language plpgsql security definer set search_path='' as $$
declare t text; b text; banned boolean;
begin
  select account_status='banned_forever' or restored_at is not null into banned from public.profiles where id=new.user_id;
  if banned then t := 'Account closed'; b := 'Your KikiChat account has been permanently closed due to severe violations of our Terms of Service.';
  elsif new.severity='critical' or new.strike_number>=3 then t := 'Account suspended';
    b := '🔒 Your account has been suspended due to repeated policy violations. Your case is currently under review—please wait 15 days for a final decision.';
  elsif new.strike_number=2 then t := 'Final Warning (2/3)';
    b := '🚨 Final Warning (2/3): You have violated KikiChat''s community rules a second time. One more violation will immediately suspend and lock your account for 15 days.';
  else t := 'Community Safety Warning (1/3)';
    b := '⚠️ Community Safety Warning (1/3): Your recent activity violated KikiChat''s safety guidelines regarding explicit or inappropriate content. Please stop immediately—repeated violations will result in account suspension.';
  end if;
  insert into public.notifications(recipient_id,type,category,title,body,priority,target_url,metadata)
  values(new.user_id, case when t like 'Account%' then 'moderation_suspension' else 'moderation_warning' end,
    'system', t, b, case when t like 'Account%' then 'critical' else 'high' end, '#/settings/security',
    jsonb_build_object('violation_id',new.id,'strike',new.strike_number));
  return new;
end $$;
