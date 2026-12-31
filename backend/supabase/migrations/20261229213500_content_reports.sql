-- Reports are private to the backend; authenticated users can submit only through the validated API.
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post','comment','user','story')),
  target_id uuid not null,
  reason text not null check (reason in ('spam','harassment','hate','nudity','violence','scam','impersonation','other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'pending' check (status in ('pending','reviewed','actioned','dismissed')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists content_reports_status_created_idx on public.content_reports(status, created_at desc);
create index if not exists content_reports_reviewed_by_idx on public.content_reports(reviewed_by);
create unique index if not exists content_reports_one_open_per_target_idx
  on public.content_reports(reporter_id,target_type,target_id) where status='pending';
alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon, authenticated;
