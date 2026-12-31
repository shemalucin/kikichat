-- Expanded per-account settings and moderation controls.
begin;

alter table public.user_settings
  add column if not exists private_account boolean not null default false,
  add column if not exists show_activity_status boolean not null default true,
  add column if not exists allow_comments text not null default 'everyone'
    check (allow_comments in ('everyone','following','mutual','none')),
  add column if not exists allow_tags text not null default 'everyone'
    check (allow_tags in ('everyone','following','mutual','none')),
  add column if not exists hidden_words text[] not null default '{}',
  add column if not exists autoplay_videos boolean not null default true,
  add column if not exists data_saver boolean not null default false,
  add column if not exists theme text not null default 'dark'
    check (theme in ('dark','light','system')),
  add column if not exists language text not null default 'English',
  add column if not exists reduce_motion boolean not null default false,
  add column if not exists high_contrast boolean not null default false,
  add column if not exists text_scale text not null default 'normal'
    check (text_scale in ('small','normal','large','largest')),
  add column if not exists accent_color text not null default 'orange',
  add column if not exists feed_width text not null default 'standard';

create table if not exists public.muted_accounts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  muted_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,muted_user_id),
  check(user_id<>muted_user_id)
);
create table if not exists public.restricted_accounts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  restricted_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,restricted_user_id),
  check(user_id<>restricted_user_id)
);
alter table public.muted_accounts enable row level security;
alter table public.restricted_accounts enable row level security;
drop policy if exists muted_accounts_owner on public.muted_accounts;
create policy muted_accounts_owner on public.muted_accounts for all to authenticated
  using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
drop policy if exists restricted_accounts_owner on public.restricted_accounts;
create policy restricted_accounts_owner on public.restricted_accounts for all to authenticated
  using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
grant select,insert,delete on public.muted_accounts,public.restricted_accounts to authenticated;

alter table public.notification_preferences
  add column if not exists email_enabled boolean not null default true,
  add column if not exists push_enabled boolean not null default true,
  add column if not exists in_app_enabled boolean not null default true,
  add column if not exists replies boolean not null default true,
  add column if not exists follow_backs boolean not null default true,
  add column if not exists system_updates boolean not null default true;

alter table public.user_settings drop constraint if exists user_settings_text_scale_check;
alter table public.user_settings add constraint user_settings_text_scale_check
  check (text_scale in ('small','normal','large','largest'));

commit;