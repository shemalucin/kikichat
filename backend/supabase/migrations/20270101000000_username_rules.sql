-- Applies to new names and changes, so existing accounts keep working.
create or replace function public.check_username() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.username is not distinct from old.username then return new; end if;
  new.username := lower(new.username);
  if tg_op = 'UPDATE' and new.username !~ '^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]{3,30}$' then
    raise exception 'Invalid username' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext(new.username));
  if exists(select 1 from profiles where lower(username) = new.username and id <> new.id) then
    raise exception 'Username taken' using errcode = '23505';
  end if;
  return new;
end $$;
drop trigger if exists check_username on public.profiles;
create trigger check_username before insert or update of username on public.profiles for each row execute function public.check_username();
