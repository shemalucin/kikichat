-- Auth upgrade. Run AFTER 20261225000000_init_social_platform.sql.
-- Additive only: no table is created, dropped or emptied. Safe to run more than once.

-- 1. Usernames are unique regardless of letter case.
do $$
begin
  if exists (select 1 from public.profiles group by lower(username) having count(*) > 1) then
    raise warning 'Some usernames differ only by letter case. Rename them, then run this file again.';
  else
    create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));
  end if;
end;
$$;

-- 2. Lets the backend (and nobody else) check whether an email is already registered.
create or replace function public.auth_email_exists(check_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users where lower(email) = lower(check_email));
$$;

revoke all on function public.auth_email_exists(text) from public, anon, authenticated;
grant execute on function public.auth_email_exists(text) to service_role;

-- 3. The backend needs to read and update profiles with the secret key.
grant usage on schema public to service_role;
grant select, update on table public.profiles to service_role;

-- 4. Give a profile to any account created before the sign-up trigger existed.
insert into public.profiles (id, username, full_name)
select
  u.id,
  'user_' || substr(replace(u.id::text, '-', ''), 1, 20),
  coalesce(u.raw_user_meta_data->>'full_name', '')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;

notify pgrst, 'reload schema';
