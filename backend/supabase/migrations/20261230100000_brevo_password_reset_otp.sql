-- Brevo OTP password recovery. No Supabase recovery links are sent by this flow.
create table if not exists public.password_reset_otp_challenges (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  verified_at timestamptz,
  reset_token_hash text,
  reset_token_expires_at timestamptz,
  last_sent_at timestamptz not null default now(),
  send_window_started_at timestamptz not null default now(),
  send_count smallint not null default 1 check (send_count between 1 and 5),
  created_at timestamptz not null default now()
);
create unique index if not exists password_reset_otp_email_idx
  on public.password_reset_otp_challenges (lower(email));
alter table public.password_reset_otp_challenges enable row level security;
revoke all on table public.password_reset_otp_challenges from public, anon, authenticated;
grant select, insert, update, delete on table public.password_reset_otp_challenges to service_role;

create or replace function public.find_password_reset_user(p_email text)
returns table(user_id uuid, email text, full_name text)
language sql stable security definer set search_path = ''
as $$
  select u.id, lower(u.email), coalesce(u.raw_user_meta_data->>'full_name', '')
  from auth.users u
  where lower(u.email) = lower(trim(p_email))
    and u.email_confirmed_at is not null
  limit 1;
$$;

create or replace function public.store_password_reset_otp(
  p_user_id uuid, p_email text, p_code_hash text, p_expires_at timestamptz,
  p_cooldown_seconds integer default 60
)
returns text language plpgsql security definer set search_path = ''
as $$
declare current_row public.password_reset_otp_challenges%rowtype;
  next_window timestamptz; next_count smallint;
begin
  perform pg_advisory_xact_lock(hashtext(p_user_id::text));
  select * into current_row from public.password_reset_otp_challenges
    where user_id = p_user_id for update;
  if found then
    if current_row.last_sent_at > now() - make_interval(secs => greatest(p_cooldown_seconds, 1)) then
      return 'cooldown';
    end if;
    if current_row.send_window_started_at > now() - interval '1 hour'
       and current_row.send_count >= 5 then return 'rate_limited'; end if;
    if current_row.send_window_started_at <= now() - interval '1 hour' then
      next_window := now(); next_count := 1;
    else next_window := current_row.send_window_started_at; next_count := current_row.send_count + 1;
    end if;
    update public.password_reset_otp_challenges
    set email = lower(p_email), code_hash = p_code_hash, expires_at = p_expires_at,
        attempts = 0, verified_at = null, reset_token_hash = null,
        reset_token_expires_at = null, last_sent_at = now(),
        send_window_started_at = next_window, send_count = next_count
    where user_id = p_user_id;
  else
    insert into public.password_reset_otp_challenges(user_id,email,code_hash,expires_at)
    values(p_user_id,lower(p_email),p_code_hash,p_expires_at);
  end if;
  return 'sent';
end;
$$;

create or replace function public.consume_password_reset_otp(
  p_email text, p_code_hash text
)
returns table(status text, user_id uuid)
language plpgsql security definer set search_path = ''
as $$
declare challenge public.password_reset_otp_challenges%rowtype;
begin
  select * into challenge from public.password_reset_otp_challenges c
    where lower(c.email) = lower(trim(p_email)) for update;
  if not found then return query select 'invalid'::text, null::uuid; return; end if;
  if challenge.expires_at <= now() then return query select 'expired'::text, challenge.user_id; return; end if;
  if challenge.verified_at is not null then return query select 'already_verified'::text, challenge.user_id; return; end if;
  if challenge.attempts >= 5 then return query select 'locked'::text, challenge.user_id; return; end if;
  if challenge.code_hash <> p_code_hash then
    update public.password_reset_otp_challenges set attempts = attempts + 1 where user_id = challenge.user_id;
    if challenge.attempts + 1 >= 5 then return query select 'locked'::text, challenge.user_id;
    else return query select 'invalid'::text, challenge.user_id; end if;
    return;
  end if;
  update public.password_reset_otp_challenges set verified_at = now() where user_id = challenge.user_id;
  return query select 'verified'::text, challenge.user_id;
end;
$$;

create or replace function public.set_password_reset_token(
  p_user_id uuid, p_code_hash text, p_token_hash text, p_token_expires_at timestamptz
)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.password_reset_otp_challenges
  set reset_token_hash = p_token_hash, reset_token_expires_at = p_token_expires_at
  where user_id = p_user_id and code_hash = p_code_hash
    and verified_at is not null and expires_at > now();
  return found;
end;
$$;

create or replace function public.consume_password_reset_token(p_email text, p_token_hash text)
returns uuid language sql security definer set search_path = ''
as $$
  with consumed as (
    delete from public.password_reset_otp_challenges
    where lower(email) = lower(trim(p_email))
      and reset_token_hash = p_token_hash
      and reset_token_expires_at > now()
    returning user_id
  )
  select user_id from consumed limit 1;
$$;

revoke all on function public.find_password_reset_user(text) from public, anon, authenticated;
revoke all on function public.store_password_reset_otp(uuid,text,text,timestamptz,integer) from public, anon, authenticated;
revoke all on function public.consume_password_reset_otp(text,text) from public, anon, authenticated;
revoke all on function public.set_password_reset_token(uuid,text,text,timestamptz) from public, anon, authenticated;
revoke all on function public.consume_password_reset_token(text,text) from public, anon, authenticated;
grant execute on function public.find_password_reset_user(text) to service_role;
grant execute on function public.store_password_reset_otp(uuid,text,text,timestamptz,integer) to service_role;
grant execute on function public.consume_password_reset_otp(text,text) to service_role;
grant execute on function public.set_password_reset_token(uuid,text,text,timestamptz) to service_role;
grant execute on function public.consume_password_reset_token(text,text) to service_role;
notify pgrst, 'reload schema';
