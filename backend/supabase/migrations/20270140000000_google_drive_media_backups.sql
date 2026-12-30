-- Track optional copies from existing KikiChat Storage buckets to each user's own Google Drive.
-- Media remains in the existing Supabase buckets; this table stores backup metadata only.

alter table public.google_drive_connections
  add column if not exists drive_folder_id text;

create table if not exists public.google_drive_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_bucket text not null check (storage_bucket in (
    'post-media','stories-media','chat-attachments','group-chat-media','avatars','generated-images'
  )),
  storage_path text not null,
  drive_file_id text,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  status text not null default 'pending'
    check (status in ('pending','uploading','backed_up','failed')),
  last_error text,
  backed_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, storage_bucket, storage_path)
);

create index if not exists google_drive_backups_user_status_idx
  on public.google_drive_backups(user_id, status, updated_at desc);

alter table public.google_drive_backups enable row level security;
revoke all on public.google_drive_backups from anon, authenticated;


-- Durable retry scheduling for the Render-side queue worker.
alter table public.google_drive_backups
  add column if not exists attempt_count integer not null default 0 check (attempt_count >= 0);
alter table public.google_drive_backups
  add column if not exists next_attempt_at timestamptz;
create index if not exists google_drive_backups_queue_idx
  on public.google_drive_backups(status, next_attempt_at, updated_at)
  where status in ('pending','uploading');
