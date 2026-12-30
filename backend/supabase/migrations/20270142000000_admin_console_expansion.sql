begin;
alter table public.admin_users drop constraint if exists admin_users_role_check;
update public.admin_users set role='super_admin' where role='admin';
alter table public.admin_users add constraint admin_users_role_check check(role in ('super_admin','moderator','support_agent'));
alter table public.profiles add column if not exists is_shadowbanned boolean not null default false, add column if not exists shadowban_reason text, add column if not exists shadowbanned_at timestamptz;
alter table public.admin_audit_log add column if not exists metadata jsonb not null default '{}'::jsonb;
create table if not exists public.admin_verification_requests(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,kind text not null default 'verified' check(kind in ('verified','premium')),reason text not null default '' check(char_length(reason)<=2000),evidence_url text,status text not null default 'pending' check(status in ('pending','approved','rejected')),admin_note text not null default '' check(char_length(admin_note)<=2000),reviewed_by uuid references auth.users(id) on delete set null,reviewed_at timestamptz,created_at timestamptz not null default now());
create index if not exists admin_verification_status_idx on public.admin_verification_requests(status,created_at desc);
create table if not exists public.admin_ip_rules(id uuid primary key default gen_random_uuid(),ip_address text not null unique,reason text not null default '',expires_at timestamptz,created_by uuid references auth.users(id) on delete set null,created_at timestamptz not null default now());
create table if not exists public.admin_keyword_rules(id uuid primary key default gen_random_uuid(),keyword text not null unique check(char_length(btrim(keyword)) between 2 and 100),scope text not null default 'all' check(scope in ('all','caption')),action text not null default 'review' check(action in ('block','review')),is_active boolean not null default true,created_by uuid references auth.users(id) on delete set null,created_at timestamptz not null default now());
create table if not exists public.admin_featured_content(id uuid primary key default gen_random_uuid(),target_type text not null check(target_type in ('post','story')),target_id uuid not null,label text not null default '',starts_at timestamptz not null default now(),ends_at timestamptz,created_by uuid references auth.users(id) on delete set null,created_at timestamptz not null default now(),unique(target_type,target_id));
alter table public.admin_verification_requests enable row level security;
alter table public.admin_ip_rules enable row level security;
alter table public.admin_keyword_rules enable row level security;
alter table public.admin_featured_content enable row level security;
revoke all on public.admin_verification_requests,public.admin_ip_rules,public.admin_keyword_rules,public.admin_featured_content from anon,authenticated;
drop policy if exists "hide_blocked" on public.posts;
drop policy if exists "posts_visible_approved" on public.posts;
drop policy if exists "private_account_posts" on public.posts;
create policy posts_visible_approved on public.posts for select to anon,authenticated using(not hidden_from_me(user_id) and (user_id=(select auth.uid()) or not exists(select 1 from public.profiles p where p.id=posts.user_id and p.is_shadowbanned)) and (moderation_status='approved' or (user_id=(select auth.uid()) and moderation_status in ('pending','review'))) and (not private.is_private_account(user_id) or user_id=(select auth.uid()) or exists(select 1 from public.follows f where f.follower_id=(select auth.uid()) and f.following_id=posts.user_id)));
drop policy if exists "Comments visible unless blocked" on public.comments;
drop policy if exists "hide_blocked" on public.comments;
create policy comments_visible_with_shadowban on public.comments for select to anon,authenticated using(not hidden_from_me(user_id) and (user_id=(select auth.uid()) or not exists(select 1 from public.profiles p where p.id=comments.user_id and p.is_shadowbanned)));
drop policy if exists stories_read on public.stories;
create policy stories_read on public.stories for select to authenticated using(moderation_status='approved' and expires_at>now() and can_see_story(user_id,audience) and (user_id=(select auth.uid()) or not exists(select 1 from public.profiles p where p.id=stories.user_id and p.is_shadowbanned)));
create schema if not exists private;
create or replace function private.enforce_admin_keyword_rules() returns trigger language plpgsql security definer set search_path=public,private,pg_temp as $$
declare r record; caption_text text; caller_role text;
begin
 if TG_OP='UPDATE' and new.caption is not distinct from old.caption then return new; end if;
 caller_role:=current_setting('request.jwt.claim.role',true);
 if auth.uid() is null and coalesce(caller_role,'')<>'service_role' then return new; end if;
 if auth.uid() is not null and auth.uid()<>new.user_id then return new; end if;
 caption_text:=lower(coalesce(to_jsonb(new)->>'caption',''));
 if caption_text='' then return new; end if;
 for r in select keyword,action from public.admin_keyword_rules where is_active loop
  if position(lower(r.keyword) in caption_text)>0 then
   if r.action='block' then raise exception 'This content contains a restricted phrase.' using errcode='22023'; end if;
   new.moderation_status:='review';
  end if;
 end loop;
 return new;
end; $$;
drop trigger if exists admin_keyword_guard_posts on public.posts;
create trigger admin_keyword_guard_posts before insert or update on public.posts for each row execute function private.enforce_admin_keyword_rules();
drop trigger if exists admin_keyword_guard_stories on public.stories;
create trigger admin_keyword_guard_stories before insert or update on public.stories for each row execute function private.enforce_admin_keyword_rules();
commit;