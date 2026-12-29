begin;

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 3 and 70),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  description text not null default '' check (char_length(description) <= 1200),
  privacy text not null default 'public' check (privacy in ('public','private')),
  cover_url text,
  member_count integer not null default 0 check (member_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists communities_created_idx on public.communities(created_at desc);
create index if not exists communities_name_search_idx on public.communities using gin (to_tsvector('simple', name || ' ' || description));

create table if not exists public.community_members (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member','moderator','admin')),
  status text not null default 'active' check (status in ('pending','active','banned')),
  joined_at timestamptz not null default now(),
  unique (community_id,user_id)
);
create index if not exists community_members_user_idx on public.community_members(user_id,status);
create index if not exists community_members_community_idx on public.community_members(community_id,status);

create or replace function public.kc_is_community_member(p_community_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $ select exists(select 1 from public.community_members m where m.community_id=p_community_id and m.user_id=(select auth.uid()) and m.status='active') $;
revoke all on function public.kc_is_community_member(uuid) from public,anon;
grant execute on function public.kc_is_community_member(uuid) to authenticated;

create or replace function public.kc_update_community_member_count()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'active' then
    update public.communities set member_count = member_count + 1, updated_at = now() where id = new.community_id;
  elsif tg_op = 'DELETE' and old.status = 'active' then
    update public.communities set member_count = greatest(0,member_count - 1), updated_at = now() where id = old.community_id;
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status then
    update public.communities set member_count = greatest(0,member_count + case when new.status='active' then 1 else -1 end), updated_at = now() where id = new.community_id;
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;
revoke all on function public.kc_update_community_member_count() from public,anon,authenticated;
drop trigger if exists kc_community_member_count on public.community_members;
create trigger kc_community_member_count after insert or update of status or delete on public.community_members
for each row execute function public.kc_update_community_member_count();

create or replace function public.kc_add_community_creator()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.community_members(community_id,user_id,role,status)
  values(new.id,new.creator_id,'admin','active') on conflict(community_id,user_id) do nothing;
  return new;
end $$;
revoke all on function public.kc_add_community_creator() from public,anon,authenticated;
drop trigger if exists kc_community_creator_member on public.communities;
create trigger kc_community_creator_member after insert on public.communities
for each row execute function public.kc_add_community_creator();

alter table public.communities enable row level security;
alter table public.community_members enable row level security;
drop policy if exists kc_communities_read on public.communities;
create policy kc_communities_read on public.communities for select to authenticated
using (privacy='public' or creator_id=(select auth.uid()) or public.kc_is_community_member(id));
drop policy if exists kc_communities_create on public.communities;
create policy kc_communities_create on public.communities for insert to authenticated with check(creator_id=(select auth.uid()));
drop policy if exists kc_communities_update on public.communities;
create policy kc_communities_update on public.communities for update to authenticated
using (creator_id=(select auth.uid()) or exists(select 1 from public.community_members m where m.community_id=id and m.user_id=(select auth.uid()) and m.role in ('admin','moderator') and m.status='active'))
with check (creator_id=(select auth.uid()) or exists(select 1 from public.community_members m where m.community_id=id and m.user_id=(select auth.uid()) and m.role in ('admin','moderator') and m.status='active'));
drop policy if exists kc_community_members_read on public.community_members;
create policy kc_community_members_read on public.community_members for select to authenticated
using (user_id=(select auth.uid()) or public.kc_is_community_member(community_id) or exists(select 1 from public.communities c where c.id=community_members.community_id and c.privacy='public'));
drop policy if exists kc_community_members_join on public.community_members;
create policy kc_community_members_join on public.community_members for insert to authenticated
with check (user_id=(select auth.uid()) and role='member' and status in ('active','pending') and exists(select 1 from public.communities c where c.id=community_id and ((c.privacy='public' and status='active') or (c.privacy='private' and status='pending'))));
drop policy if exists kc_community_members_leave on public.community_members;
create policy kc_community_members_leave on public.community_members for delete to authenticated using(user_id=(select auth.uid()) and role='member');

create table if not exists public.platform_events (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  community_id uuid references public.communities(id) on delete set null,
  title text not null check(char_length(btrim(title)) between 3 and 120),
  description text not null default '' check(char_length(description)<=4000),
  starts_at timestamptz not null,
  ends_at timestamptz,
  timezone text not null default 'UTC',
  location text not null default '' check(char_length(location)<=240),
  cover_url text,
  visibility text not null default 'public' check(visibility in ('public','community')),
  status text not null default 'published' check(status in ('draft','published','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(ends_at is null or ends_at>starts_at),
  check(visibility<>'community' or community_id is not null)
);
create index if not exists platform_events_start_idx on public.platform_events(starts_at) where status='published';
create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.platform_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  response text not null default 'going' check(response in ('going','interested')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,user_id)
);
create index if not exists event_rsvps_user_idx on public.event_rsvps(user_id);
alter table public.platform_events enable row level security;
alter table public.event_rsvps enable row level security;
drop policy if exists kc_events_read on public.platform_events;
create policy kc_events_read on public.platform_events for select to authenticated
using(status='published' and (visibility='public' or public.kc_is_community_member(community_id)) or created_by=(select auth.uid()));
drop policy if exists kc_events_create on public.platform_events;
create policy kc_events_create on public.platform_events for insert to authenticated
with check(created_by=(select auth.uid()) and (community_id is null or exists(select 1 from public.community_members m where m.community_id=platform_events.community_id and m.user_id=(select auth.uid()) and m.role in ('admin','moderator') and m.status='active')));
drop policy if exists kc_events_update on public.platform_events;
create policy kc_events_update on public.platform_events for update to authenticated using(created_by=(select auth.uid())) with check(created_by=(select auth.uid()));
drop policy if exists kc_events_delete on public.platform_events;
create policy kc_events_delete on public.platform_events for delete to authenticated using(created_by=(select auth.uid()));
drop policy if exists kc_event_rsvps_read on public.event_rsvps;
create policy kc_event_rsvps_read on public.event_rsvps for select to authenticated
using(user_id=(select auth.uid()) or exists(select 1 from public.platform_events e where e.id=event_id and e.created_by=(select auth.uid())));
drop policy if exists kc_event_rsvps_write on public.event_rsvps;
create policy kc_event_rsvps_write on public.event_rsvps for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.platform_events e where e.id=event_id and e.status='published' and e.starts_at>now()));
drop policy if exists kc_event_rsvps_update on public.event_rsvps;
create policy kc_event_rsvps_update on public.event_rsvps for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
drop policy if exists kc_event_rsvps_delete on public.event_rsvps;
create policy kc_event_rsvps_delete on public.event_rsvps for delete to authenticated using(user_id=(select auth.uid()));

create table if not exists public.content_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  caption text not null default '' check(char_length(caption)<=5000),
  media_type text not null default 'text' check(media_type in ('text','image','video','link')),
  external_url text,
  status text not null default 'draft' check(status='draft'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_drafts_user_updated_idx on public.content_drafts(user_id,updated_at desc);
alter table public.content_drafts enable row level security;
drop policy if exists kc_content_drafts_owner on public.content_drafts;
create policy kc_content_drafts_owner on public.content_drafts for all to authenticated
using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));

grant select,insert,update,delete on public.communities,public.community_members,public.platform_events,public.event_rsvps,public.content_drafts to authenticated;
commit;