-- KikiChat Admin Panel foundation.
-- Additive and idempotent: adds columns, tables, triggers, functions and default settings.
-- Every table created here is read/written only by the Express backend (service role);
-- client roles receive no grants, matching the existing admin tables.

begin;

-- 1. Administrative roles ------------------------------------------------------------------
alter table public.admin_users drop constraint if exists admin_users_role_check;
update public.admin_users set role = 'super_admin' where role = 'admin';
alter table public.admin_users
  add constraint admin_users_role_check check (role in ('super_admin', 'moderator', 'support_agent'));
alter table public.admin_users alter column role set default 'support_agent';
alter table public.admin_users add column if not exists added_by uuid references auth.users(id) on delete set null;
create index if not exists admin_users_role_idx on public.admin_users(role);

-- 2. Account safety: suspensions, shadowbans and pinned content -----------------------------
alter table public.profiles add column if not exists shadow_banned boolean not null default false;
alter table public.profiles add column if not exists shadow_banned_at timestamptz;
alter table public.profiles add column if not exists shadow_ban_reason text;
alter table public.profiles drop constraint if exists profiles_account_status_check;
alter table public.profiles add constraint profiles_account_status_check
  check (account_status in ('active', 'suspended', 'suspended_review', 'banned_forever'));
alter table public.posts add column if not exists shadow_hidden boolean not null default false;
alter table public.posts add column if not exists is_pinned boolean not null default false;
alter table public.posts add column if not exists pinned_until timestamptz;
alter table public.stories add column if not exists shadow_hidden boolean not null default false;
create index if not exists posts_pinned_idx on public.posts(is_pinned, pinned_until) where is_pinned = true;

-- Comments can be held, hidden and restored the same way as posts and stories.
alter table public.comments add column if not exists moderation_status text not null default 'approved'
  check (moderation_status in ('pending', 'approved', 'removed', 'review'));
drop policy if exists "Comments are public" on public.comments;
drop policy if exists comments_visible_approved on public.comments;
create policy comments_visible_approved on public.comments for select to anon, authenticated
  using (moderation_status = 'approved');
drop trigger if exists comments_protect_moderation_status on public.comments;
create trigger comments_protect_moderation_status before update on public.comments
  for each row execute function public.protect_moderation_status();

-- Clients may never change safety fields on their own profile.
create or replace function public.protect_account_safety_fields()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and (
    new.account_status is distinct from old.account_status or
    new.warning_count is distinct from old.warning_count or
    new.suspended_until is distinct from old.suspended_until or
    new.moderation_note is distinct from old.moderation_note or
    new.shadow_banned is distinct from old.shadow_banned or
    new.shadow_banned_at is distinct from old.shadow_banned_at or
    new.shadow_ban_reason is distinct from old.shadow_ban_reason
  ) then
    raise exception using errcode = '42501', message = 'account_safety_fields_managed_by_server';
  end if;
  return new;
end;
$$;

-- 3. Verification requests -------------------------------------------------------------------
create table if not exists public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'verified' check (kind in ('verified', 'premium')),
  reason text not null check (char_length(btrim(reason)) between 10 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists verification_requests_one_pending_idx
  on public.verification_requests(user_id, kind) where status = 'pending';
create index if not exists verification_requests_status_created_idx
  on public.verification_requests(status, created_at desc);
alter table public.verification_requests enable row level security;
revoke all on public.verification_requests from anon, authenticated;

-- 4. Security center -------------------------------------------------------------------------
create table if not exists public.login_attempts (
  id bigint generated always as identity primary key,
  scope text not null default 'admin' check (scope in ('admin', 'app')),
  email text not null default '',
  ip text not null default '',
  user_agent text not null default '',
  success boolean not null default false,
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists login_attempts_created_idx on public.login_attempts(created_at desc);
create index if not exists login_attempts_ip_created_idx on public.login_attempts(ip, created_at desc);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;

create table if not exists public.blocked_ips (
  ip text primary key,
  reason text not null default '',
  blocked_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
alter table public.blocked_ips enable row level security;
revoke all on public.blocked_ips from anon, authenticated;

create table if not exists public.banned_keywords (
  id uuid primary key default gen_random_uuid(),
  word text not null unique check (char_length(btrim(word)) between 2 and 80),
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.banned_keywords enable row level security;
revoke all on public.banned_keywords from anon, authenticated;

-- 5. Ads and monetization ledger ---------------------------------------------------------------
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null default '' check (char_length(body) <= 2000),
  advertiser_name text not null default '' check (char_length(advertiser_name) <= 120),
  target_url text not null check (target_url ~* '^https?://'),
  image_url text,
  placement text not null default 'feed' check (placement in ('feed', 'stories', 'sidebar', 'explore')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paused', 'ended')),
  budget_cents integer not null default 0 check (budget_cents >= 0),
  spent_cents integer not null default 0 check (spent_cents >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ad_campaigns_status_created_idx on public.ad_campaigns(status, created_at desc);
alter table public.ad_campaigns enable row level security;
revoke all on public.ad_campaigns from anon, authenticated;

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('subscription', 'coins', 'payout', 'refund', 'adjustment')),
  amount_cents integer not null check (amount_cents <> 0),
  currency text not null default 'USD' check (char_length(currency) = 3),
  status text not null default 'completed' check (status in ('completed', 'pending', 'failed')),
  provider_ref text not null default '',
  note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists wallet_transactions_created_idx on public.wallet_transactions(created_at desc);
create index if not exists wallet_transactions_user_created_idx on public.wallet_transactions(user_id, created_at desc);
alter table public.wallet_transactions enable row level security;
revoke all on public.wallet_transactions from anon, authenticated;

-- 6. Audit trail details -------------------------------------------------------------------------
alter table public.admin_audit_log add column if not exists details jsonb not null default '{}'::jsonb;
alter table public.admin_audit_log add column if not exists ip text;
alter table public.admin_audit_log add column if not exists user_agent text;
create index if not exists admin_audit_log_admin_idx on public.admin_audit_log(admin_id, created_at desc);
create index if not exists admin_audit_log_action_idx on public.admin_audit_log(action);

-- 7. Default platform settings ---------------------------------------------------------------------
insert into public.platform_settings(key, value, description) values
  ('platform_name', '"KikiChat"'::jsonb, 'Platform name shown across the product.'),
  ('logo_url', '""'::jsonb, 'Public logo URL used by the site and admin panel.'),
  ('brand_color', '"#FF8000"'::jsonb, 'Primary accent color.'),
  ('maintenance_message', '"KikiChat is temporarily unavailable for scheduled maintenance. Please try again shortly."'::jsonb, 'Message shown while maintenance mode is on.'),
  ('terms_of_service', '""'::jsonb, 'Terms of Service content override. Empty uses the built-in page.'),
  ('privacy_policy', '""'::jsonb, 'Privacy Policy content override. Empty uses the built-in page.'),
  ('support_email', '""'::jsonb, 'Support contact email shown in the Help Center.')
on conflict(key) do nothing;

-- 8. Content guards: shadowbanned authors and banned keywords are held for review ----------------
create or replace function public.apply_content_guards()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles p where p.id = new.user_id and p.shadow_banned) then
    new.moderation_status := 'review';
    new.shadow_hidden := true;
  end if;
  if exists (select 1 from public.banned_keywords k where k.word <> '' and new.caption ilike '%' || k.word || '%') then
    new.moderation_status := 'review';
  end if;
  return new;
end $$;
revoke all on function public.apply_content_guards() from public, anon, authenticated;
drop trigger if exists posts_content_guards on public.posts;
create trigger posts_content_guards before insert on public.posts
  for each row execute function public.apply_content_guards();
drop trigger if exists stories_content_guards on public.stories;
create trigger stories_content_guards before insert on public.stories
  for each row execute function public.apply_content_guards();

create or replace function public.apply_comment_guards()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles p where p.id = new.user_id and p.shadow_banned) then
    new.moderation_status := 'review';
  end if;
  if exists (select 1 from public.banned_keywords k where k.word <> '' and new.body ilike '%' || k.word || '%') then
    new.moderation_status := 'review';
  end if;
  return new;
end $$;
revoke all on function public.apply_comment_guards() from public, anon, authenticated;
drop trigger if exists comments_content_guards on public.comments;
create trigger comments_content_guards before insert on public.comments
  for each row execute function public.apply_comment_guards();

-- 9. Trending: pinned posts stay on top while the pin is active ----------------------------------
create or replace function public.trending_posts(p_limit integer default 5, p_videos_only boolean default false)
returns table(post_id uuid, views bigint, likes bigint, comments bigint, score double precision)
language sql stable security definer set search_path = '' as $$
  with activity as (
    select v.post_id, v.user_id, 'view' as kind, v.created_at from public.post_views v
    union all
    select l.post_id, l.user_id, 'like', l.created_at from public.likes l
    union all
    select c.post_id, c.user_id, 'comment', c.created_at from public.comments c
    union all
    select r.post_id, r.user_id, 'comment', r.created_at from public.replies r
  ),
  totals as (
    select p.id, p.created_at,
      case when p.is_pinned and (p.pinned_until is null or p.pinned_until > now()) then true else false end as pinned,
      count(distinct a.user_id) filter (where a.kind = 'view') as views,
      count(distinct a.user_id) filter (where a.kind = 'like') as likes,
      count(distinct a.user_id) filter (where a.kind = 'comment') as commenters,
      count(distinct (a.user_id, a.kind)) filter (where a.created_at > now() - interval '48 hours') as recent
    from public.posts p
    left join activity a on a.post_id = p.id and a.user_id <> p.user_id
    where auth.uid() is not null
      and p.moderation_status = 'approved'
      and not public.hidden_from_me(p.user_id)
      and (
        not private.is_private_account(p.user_id)
        or p.user_id = auth.uid()
        or exists(select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = p.user_id)
      )
      and (p.media_url is not null or p.external_url is not null)
      and (not p_videos_only
        or (p.media_type = 'video' and p.media_url is not null)
        or (p.media_type = 'link' and p.external_url ~* '(youtube\.com|youtu\.be|vimeo\.com|\.(mp4|webm)(\?|$))'))
    group by p.id, p.created_at
  ),
  scored as (
    select t.id, t.views, t.likes, t.commenters,
      (1 + t.views + 3 * t.likes + 4 * t.commenters + t.recent)
        / power(greatest(extract(epoch from now() - t.created_at), 0) / 86400 + 1, 0.8)
        + case when t.pinned then 1000000 else 0 end as score
    from totals t
  )
  select s.id, s.views, s.likes, s.commenters, s.score
  from scored s
  order by s.score desc, s.id desc
  limit least(greatest(p_limit, 1), 50);
$$;
revoke all on function public.trending_posts(integer, boolean) from public, anon;
grant execute on function public.trending_posts(integer, boolean) to authenticated;

-- 10. Database health for the admin System module ------------------------------------------------
create or replace function public.admin_database_health()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'connections', (select count(*) from pg_stat_activity where datname = current_database()),
    'active_connections', (select count(*) from pg_stat_activity where datname = current_database() and state = 'active'),
    'largest_tables', coalesce((
      select jsonb_agg(jsonb_build_object('table', t.relname, 'bytes', pg_total_relation_size(t.oid), 'rows', coalesce(s.n_live_tup, 0)) order by pg_total_relation_size(t.oid) desc)
      from (
        select c.oid, c.relname, s.n_live_tup
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        left join pg_stat_user_tables s on s.relid = c.oid
        where n.nspname = 'public' and c.relkind = 'r'
        order by pg_total_relation_size(c.oid) desc
        limit 12
      ) t
      left join pg_stat_user_tables s on s.relid = t.oid
    ), '[]'::jsonb),
    'checked_at', now()
  );
$$;
revoke all on function public.admin_database_health() from public, anon, authenticated;
grant execute on function public.admin_database_health() to service_role;

-- Daily growth series for the admin dashboard (signups, posts, stories and comments).
create or replace function public.admin_growth_series(p_days integer default 14)
returns jsonb language sql stable security definer set search_path = '' as $$
  with n as (select least(greatest(coalesce(p_days, 14), 1), 90) as days),
  bounds as (select (date_trunc('day', now()) - ((select days from n) - 1) * interval '1 day') as start_at),
  days as (
    select (date_trunc('day', now()) - (g || ' days')::interval)::date as day
    from generate_series(0, (select days from n) - 1) g
  ),
  signups as (
    select p.created_at::date as day, count(*)::int as count from public.profiles p, bounds b where p.created_at >= b.start_at group by 1
  ),
  posts as (
    select p.created_at::date as day, count(*)::int as count from public.posts p, bounds b where p.created_at >= b.start_at group by 1
  ),
  stories as (
    select s.created_at::date as day, count(*)::int as count from public.stories s, bounds b where s.created_at >= b.start_at group by 1
  ),
  comments as (
    select c.created_at::date as day, count(*)::int as count from public.comments c, bounds b where c.created_at >= b.start_at group by 1
  ),
  series as (
    select
      (select jsonb_agg(to_char(d.day, 'YYYY-MM-DD') order by d.day) from days d) as days,
      coalesce((select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'count', coalesce(s.count, 0)) order by d.day) from days d left join signups s on s.day = d.day), '[]'::jsonb) as signups,
      coalesce((select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'count', coalesce(p.count, 0)) order by d.day) from days d left join posts p on p.day = d.day), '[]'::jsonb) as posts,
      coalesce((select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'count', coalesce(s.count, 0)) order by d.day) from days d left join stories s on s.day = d.day), '[]'::jsonb) as stories,
      coalesce((select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'count', coalesce(c.count, 0)) order by d.day) from days d left join comments c on c.day = d.day), '[]'::jsonb) as comments
  )
  select jsonb_build_object('days', series.days, 'signups', series.signups, 'posts', series.posts, 'stories', series.stories, 'comments', series.comments)
  from series;
$$;
revoke all on function public.admin_growth_series(integer) from public, anon, authenticated;
grant execute on function public.admin_growth_series(integer) to service_role;

notify pgrst, 'reload schema';
commit;
