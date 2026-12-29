-- Private country-of-birth field and realistic date-of-birth limits for KikiChat onboarding.
begin;
alter table public.user_settings add column if not exists country_of_birth text;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.user_settings'::regclass and conname='user_settings_country_of_birth_format_check') then
    alter table public.user_settings add constraint user_settings_country_of_birth_format_check
      check (country_of_birth is null or country_of_birth ~ '^[A-Z]{2}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.user_settings'::regclass and conname='user_settings_date_of_birth_minimum_check') then
    alter table public.user_settings add constraint user_settings_date_of_birth_minimum_check
      check (date_of_birth is null or date_of_birth >= date '1900-01-01') not valid;
  end if;
end $$;
commit;
notify pgrst, 'reload schema';
