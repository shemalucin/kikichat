-- Google Drive OAuth connections. Tokens are encrypted by the backend before storage.
create table if not exists public.google_drive_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  google_email text not null,
  refresh_token_encrypted text not null,
  access_token_encrypted text,
  access_token_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.google_drive_connections enable row level security;
revoke all on public.google_drive_connections from anon, authenticated;

-- One-time, short-lived OAuth state binds the callback to the signed-in KikiChat user.
create table if not exists public.google_drive_oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists google_drive_oauth_states_expiry_idx
  on public.google_drive_oauth_states(expires_at);
alter table public.google_drive_oauth_states enable row level security;
revoke all on public.google_drive_oauth_states from anon, authenticated;
