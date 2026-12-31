create table if not exists public.recovery_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  email text not null, phone text not null, username text not null, details text not null,
  matched_user_id uuid references public.profiles(id) on delete set null,
  email_matches boolean not null default false,
  id_path text, selfie_path text,
  status text not null default 'submitted' check (status in ('submitted','in_review','more_info','approved','rejected')),
  admin_note text not null default '',
  reviewed_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
-- RLS with no policies: only the backend's service role can read or write.
alter table public.recovery_requests enable row level security;
revoke all on public.recovery_requests from anon, authenticated;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('recovery-documents','recovery-documents',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false;
alter table public.notifications add column if not exists category text, add column if not exists title text,
  add column if not exists body text, add column if not exists priority text, add column if not exists target_url text;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type ~ '^[a-z_]+$') not valid;
