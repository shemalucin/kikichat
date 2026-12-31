-- Additive platform settings table; defaults preserve normal site operation.
create table if not exists public.platform_settings (
 key text primary key check(char_length(key) between 2 and 80),
 value jsonb not null default 'null'::jsonb,
 description text not null default '',
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table public.platform_settings enable row level security;
insert into public.platform_settings(key,value,description) values
 ('maintenance_mode','false'::jsonb,'Temporarily restrict platform access for maintenance.'),
 ('registration_enabled','true'::jsonb,'Allow new users to register.'),
 ('ai_support_enabled','true'::jsonb,'Enable AI-assisted Help Center replies.'),
 ('content_moderation_enabled','true'::jsonb,'Enable automated content moderation.')
on conflict(key) do nothing;
