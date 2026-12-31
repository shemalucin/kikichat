-- Additive only: creates new tables; changes and deletes nothing.
begin;
create table public.admin_users (user_id uuid primary key references auth.users on delete cascade, role text not null default 'super_admin' check (role in ('super_admin', 'moderator', 'support_agent')), created_at timestamptz not null default now());
create table public.verified_badges (user_id uuid not null references auth.users on delete cascade, kind text not null check (kind in ('verified','premium')), created_at timestamptz not null default now(), primary key (user_id, kind));
create table public.ai_action_requests (id uuid primary key default gen_random_uuid(), requester_id uuid references auth.users on delete set null, target_user_id uuid references auth.users on delete cascade, action text not null check (action in ('suspend','ban','restore','verify')), recommendation text not null, evidence jsonb not null default '{}', priority text not null default 'normal' check (priority in ('normal','high')), status text not null default 'pending' check (status in ('pending','approved','rejected')), decided_by uuid references auth.users on delete set null, decided_at timestamptz, created_at timestamptz not null default now());
create index on public.ai_action_requests (status, priority, created_at);
create table public.admin_audit_log (id bigint generated always as identity primary key, admin_id uuid references auth.users on delete set null, action text not null, target text, created_at timestamptz not null default now());
create index on public.admin_audit_log (created_at desc);
-- RLS on. Only the backend (secret key) reads or writes; badges are publicly readable.
alter table public.admin_users enable row level security;
alter table public.verified_badges enable row level security;
alter table public.ai_action_requests enable row level security;
alter table public.admin_audit_log enable row level security;
create policy badges_read on public.verified_badges for select using (true);
-- Sign up as this email first; otherwise these add nothing (safe to re-run these two).
insert into public.admin_users (user_id) select id from auth.users where lower(email) = 'shemakiki1@gmail.com' on conflict do nothing;
insert into public.verified_badges (user_id, kind) select user_id, 'premium' from public.admin_users on conflict do nothing;
commit;
