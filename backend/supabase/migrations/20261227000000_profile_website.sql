-- Run after the earlier migrations. Additive only; safe to run again.
alter table public.profiles add column if not exists website text not null default '';
alter table public.profiles drop constraint if exists profiles_website_format;
alter table public.profiles add constraint profiles_website_format check (website = '' or website ~* '^https?://');
notify pgrst, 'reload schema';
