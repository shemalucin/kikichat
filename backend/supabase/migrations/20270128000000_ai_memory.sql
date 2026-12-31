create table if not exists public.user_ai_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  memory_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.user_ai_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 60),
  kind text not null check (kind in ('preference','interest','goal','context','troubleshooting')),
  content text not null check (char_length(content) between 1 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);
alter table public.user_ai_settings enable row level security;
alter table public.user_ai_memories enable row level security;
drop policy if exists ai_settings_read_own on public.user_ai_settings;
create policy ai_settings_read_own on public.user_ai_settings for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists ai_memories_read_own on public.user_ai_memories;
create policy ai_memories_read_own on public.user_ai_memories for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists ai_memories_delete_own on public.user_ai_memories;
create policy ai_memories_delete_own on public.user_ai_memories for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.user_ai_settings, public.user_ai_memories from anon, authenticated;
grant select on public.user_ai_settings to authenticated;
grant select, delete on public.user_ai_memories to authenticated;
grant all on public.user_ai_settings, public.user_ai_memories to service_role;
