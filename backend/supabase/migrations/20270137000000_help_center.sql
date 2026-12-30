-- Help Center: FAQ articles (optional overrides) and support tickets.
-- Recovery reports and their private documents already live in recovery_requests
-- and the private recovery-documents bucket (20270136000000_account_recovery.sql).

create table if not exists public.help_center_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  category text not null,
  title text not null,
  summary text not null default '',
  content text not null,
  keywords text[] not null default '{}',
  sort_order integer not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- No RLS policies: only the backend's service role reads or writes help content.
alter table public.help_center_articles enable row level security;
revoke all on public.help_center_articles from anon, authenticated;

create table if not exists public.help_support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (char_length(btrim(subject)) between 5 and 140),
  category text not null check (category in ('account','security','posts','chat','groups','reels','notifications','privacy','payments','technical','other')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'open' check (status in ('open','in_progress','waiting_user','resolved','closed')),
  description text not null check (char_length(btrim(description)) between 20 and 6000),
  assigned_admin uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_reply_at timestamptz
);
create index if not exists help_support_tickets_user_updated_idx on public.help_support_tickets(user_id, updated_at desc);
create index if not exists help_support_tickets_status_updated_idx on public.help_support_tickets(status, updated_at desc);

create table if not exists public.help_support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.help_support_tickets(id) on delete cascade,
  sender_id uuid,
  sender_role text not null check (sender_role in ('user','admin','system')),
  body text not null check (char_length(btrim(body)) between 1 and 6000),
  created_at timestamptz not null default now()
);
create index if not exists help_support_messages_ticket_created_idx on public.help_support_messages(ticket_id, created_at);

-- Tickets are read and written by the backend only, so no client policies are needed.
alter table public.help_support_tickets enable row level security;
alter table public.help_support_messages enable row level security;
revoke all on public.help_support_tickets from anon, authenticated;
revoke all on public.help_support_messages from anon, authenticated;
