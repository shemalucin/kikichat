-- KikiChat support and admin additions. Additive only: no existing rows or tables are deleted.
create table if not exists public.help_center_tickets (
 id uuid primary key default gen_random_uuid(),
 user_id uuid references auth.users(id) on delete set null,
 contact_email text,
 category text not null check(category in ('personal_issue','help_someone_else','report_account','hacked_account','forgot_password','change_username','change_contacts')),
 subject text not null check(char_length(btrim(subject)) between 3 and 160),
 status text not null default 'open' check(status in ('open','waiting_user','waiting_admin','resolved','closed')),
 priority text not null default 'normal' check(priority in ('normal','high','urgent')),
 target_user_id uuid references auth.users(id) on delete set null,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists help_center_tickets_user_created_idx on public.help_center_tickets(user_id,created_at desc);
create index if not exists help_center_tickets_status_priority_idx on public.help_center_tickets(status,priority,created_at desc);
create table if not exists public.help_center_messages (
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references public.help_center_tickets(id) on delete cascade,
 sender_id uuid references auth.users(id) on delete set null,
 sender_type text not null check(sender_type in ('user','assistant','admin','system')),
 body text not null check(char_length(btrim(body)) between 1 and 8000),
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists help_center_messages_ticket_created_idx on public.help_center_messages(ticket_id,created_at);
alter table public.ai_action_requests add column if not exists ticket_id uuid references public.help_center_tickets(id) on delete set null;
create index if not exists ai_action_requests_status_priority_created_idx on public.ai_action_requests(status,priority,created_at desc);
create index if not exists ai_action_requests_ticket_idx on public.ai_action_requests(ticket_id);
create table if not exists public.system_announcements (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(btrim(title)) between 3 and 120),
 body text not null check(char_length(btrim(body)) between 1 and 4000),
 severity text not null default 'info' check(severity in ('info','success','warning','critical')),
 is_published boolean not null default false,
 starts_at timestamptz not null default now(),
 ends_at timestamptz,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists system_announcements_published_idx on public.system_announcements(is_published,starts_at desc);
alter table public.help_center_tickets enable row level security;
alter table public.help_center_messages enable row level security;
alter table public.system_announcements enable row level security;
drop policy if exists help_tickets_read_own on public.help_center_tickets;
create policy help_tickets_read_own on public.help_center_tickets for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists help_messages_read_own on public.help_center_messages;
create policy help_messages_read_own on public.help_center_messages for select to authenticated using(exists(select 1 from public.help_center_tickets t where t.id=ticket_id and t.user_id=(select auth.uid())));
drop policy if exists announcements_read_published on public.system_announcements;
create policy announcements_read_published on public.system_announcements for select to anon,authenticated using(is_published=true and starts_at<=now() and (ends_at is null or ends_at>now()));
drop policy if exists admin_users_read_self on public.admin_users;
create policy admin_users_read_self on public.admin_users for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists ai_requests_admin_read on public.ai_action_requests;
create policy ai_requests_admin_read on public.ai_action_requests for select to authenticated using(exists(select 1 from public.admin_users a where a.user_id=(select auth.uid()) and a.role='admin'));
drop policy if exists admin_audit_admin_read on public.admin_audit_log;
create policy admin_audit_admin_read on public.admin_audit_log for select to authenticated using(exists(select 1 from public.admin_users a where a.user_id=(select auth.uid()) and a.role='admin'));
