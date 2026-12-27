-- Private per-user data. Birth date and phone stay out of the public profiles table.
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  date_of_birth date check (date_of_birth <= current_date - interval '13 years'),
  region text, phone text,
  onboarded boolean not null default false,
  who_can_message text not null default 'mutual' check (who_can_message in ('mutual','following','everyone','none')),
  read_receipts boolean not null default true,
  notify_follows boolean not null default true,
  notify_likes boolean not null default true,
  notify_comments boolean not null default true
);
-- An older user_settings table may already exist: add whatever it is missing.
do $upgrade$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_settings' and column_name = 'onboarded') then
    alter table public.user_settings add column onboarded boolean not null default false;
    update public.user_settings set onboarded = true;
  end if;
end $upgrade$;
alter table public.user_settings
  add column if not exists date_of_birth date check (date_of_birth <= current_date - interval '13 years'),
  add column if not exists region text,
  add column if not exists phone text,
  add column if not exists who_can_message text not null default 'mutual' check (who_can_message in ('mutual','following','everyone','none')),
  add column if not exists read_receipts boolean not null default true,
  add column if not exists notify_follows boolean not null default true,
  add column if not exists notify_likes boolean not null default true,
  add column if not exists notify_comments boolean not null default true;
create unique index if not exists user_settings_user_id_key on public.user_settings (user_id);
insert into public.user_settings (user_id, onboarded) select id, true from public.profiles on conflict do nothing;
create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  primary key (blocker_id, blocked_id), check (blocker_id <> blocked_id)
);
alter table public.user_settings enable row level security;
alter table public.blocks enable row level security;
drop policy if exists own_settings on public.user_settings;
create policy own_settings on public.user_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists own_blocks on public.blocks;
create policy own_blocks on public.blocks for all using (auth.uid() = blocker_id) with check (auth.uid() = blocker_id);

create or replace function can_message(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() in (a,b)
    and not exists(select 1 from blocks where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a))
    and case coalesce((select who_can_message from user_settings where user_id = case when a=auth.uid() then b else a end),'mutual')
      when 'everyone' then true
      when 'none' then false
      when 'following' then exists(select 1 from follows where following_id=auth.uid() and follower_id = case when a=auth.uid() then b else a end)
      else is_mutual(a,b) end $$;
create or replace function chat_open(c uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from conversations where id=c and auth.uid() in (user1_id,user2_id) and can_message(user1_id,user2_id)) $$;
drop policy if exists chat_create on conversations;
create policy chat_create on conversations for insert with check (can_message(user1_id,user2_id));
create or replace function mark_messages(c uuid, seen boolean) returns void language sql security definer set search_path = public as $$
  update messages set delivered_at=coalesce(delivered_at,now()),
    read_at=case when seen and coalesce((select read_receipts from user_settings where user_id=auth.uid()),true) then coalesce(read_at,now()) else read_at end
  where conversation_id=c and chat_member(c) and sender_id<>auth.uid() $$;

create or replace function filter_notification() returns trigger language plpgsql security definer set search_path = public as $$
declare s user_settings;
begin
  select * into s from user_settings where user_id = new.recipient_id;
  if (new.type='follow' and not s.notify_follows) or (new.type='like' and not s.notify_likes)
     or (new.type in ('comment','reply') and not s.notify_comments)
     or exists(select 1 from blocks where blocker_id=new.recipient_id and blocked_id=new.actor_id) then return null; end if;
  return new;
end $$;
drop trigger if exists filter_notification on notifications;
create trigger filter_notification before insert on notifications for each row execute function filter_notification();

create or replace function delete_my_account() returns void language sql security definer set search_path = public as $$
  delete from auth.users where id = auth.uid() $$;
revoke execute on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;
