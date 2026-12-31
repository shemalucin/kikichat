-- Per-user Google Drive OAuth connections and media metadata.
-- OAuth refresh tokens are encrypted by the backend and never exposed through Data API.
create table if not exists public.google_drive_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token_encrypted text not null,
  drive_email text,
  root_folder_id text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.google_drive_connections enable row level security;
revoke all on public.google_drive_connections from anon, authenticated;
grant all on public.google_drive_connections to service_role;

create table if not exists public.drive_media_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  drive_file_id text not null,
  file_name text not null,
  mime_type text not null,
  media_type text not null check (media_type in ('image','video','audio','other')),
  size_bytes bigint,
  created_at timestamptz not null default now(),
  unique(user_id, drive_file_id)
);
create index if not exists drive_media_assets_user_created_idx
  on public.drive_media_assets(user_id, created_at desc);
alter table public.drive_media_assets enable row level security;
revoke all on public.drive_media_assets from anon, authenticated;
grant all on public.drive_media_assets to service_role;
