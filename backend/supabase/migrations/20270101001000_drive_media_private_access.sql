-- Mark chat and group-chat Drive uploads as private.
alter table public.drive_media_assets
  add column if not exists is_private boolean not null default false;
