-- Server-only OTP challenge storage for Brevo-delivered signup verification.
create table if not exists public.email_otp_challenges (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  verified_at timestamptz,
  last_sent_at timestamptz not null default now(),
  send_window_started_at timestamptz not null default now(),
  send_count smallint not null default 1 check (send_count between 1 and 5),
  created_at timestamptz not null default now()
);

create unique index if not exists email_otp_challenges_email_idx
  on public.email_otp_challenges (lower(email));

alter table public.email_otp_challenges enable row level security;
revoke all on table public.email_otp_challenges from public, anon, authenticated;
grant select, insert, update, delete on table public.email_otp_challenges to service_role;

create or replace function public.store_email_otp_challenge(
  p_user_id uuid,
  p_email text,
  p_code_hash text,
  p_expires_at timestamptz,
  p_cooldown_seconds integer default 60
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_row public.email_otp_challenges%rowtype;
  next_window timestamptz;
  next_count smallint;
begin
  perform pg_advisory_xact_lock(hashtext(p_user_id::text));
  select * into current_row
  from public.email_otp_challenges
  where user_id = p_user_id
  for update;

  if found then
    if current_row.last_sent_at > now() - make_interval(secs => greatest(p_cooldown_seconds, 1)) then
      return 'cooldown';
    end if;
    if current_row.send_window_started_at > now() - interval '1 hour'
       and current_row.send_count >= 5 then
      return 'rate_limited';
    end if;
    if current_row.send_window_started_at <= now() - interval '1 hour' then
      next_window := now();
      next_count := 1;
    else
      next_window := current_row.send_window_started_at;
      next_count := current_row.send_count + 1;
    end if;
    update public.email_otp_challenges
    set email = lower(p_email),
        code_hash = p_code_hash,
        expires_at = p_expires_at,
        attempts = 0,
        verified_at = null,
        last_sent_at = now(),
        send_window_started_at = next_window,
        send_count = next_count
    where user_id = p_user_id;
  else
    insert into public.email_otp_challenges (user_id, email, code_hash, expires_at)
    values (p_user_id, lower(p_email), p_code_hash, p_expires_at);
  end if;
  return 'sent';
end;
$$;

create or replace function public.consume_email_otp_challenge(
  p_email text,
  p_code_hash text
)
returns table (status text, user_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  challenge public.email_otp_challenges%rowtype;
begin
  select * into challenge
  from public.email_otp_challenges c
  where lower(c.email) = lower(trim(p_email))
  for update;

  if not found then
    return query select 'invalid'::text, null::uuid;
    return;
  end if;
  if challenge.verified_at is not null then
    return query select 'already_verified'::text, challenge.user_id;
    return;
  end if;
  if challenge.expires_at <= now() then
    return query select 'expired'::text, challenge.user_id;
    return;
  end if;
  if challenge.attempts >= 5 then
    return query select 'locked'::text, challenge.user_id;
    return;
  end if;
  if challenge.code_hash <> p_code_hash then
    update public.email_otp_challenges
    set attempts = attempts + 1
    where user_id = challenge.user_id;
    if challenge.attempts + 1 >= 5 then
      return query select 'locked'::text, challenge.user_id;
    else
      return query select 'invalid'::text, challenge.user_id;
    end if;
    return;
  end if;

  update public.email_otp_challenges
  set verified_at = now()
  where user_id = challenge.user_id;
  return query select 'verified'::text, challenge.user_id;
end;
$$;

create or replace function public.find_pending_email_otp_user(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id
  from auth.users
  where lower(email) = lower(trim(p_email))
    and email_confirmed_at is null
  limit 1;
$$;

create or replace function public.clear_email_otp_challenge(
  p_user_id uuid,
  p_code_hash text
)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.email_otp_challenges
  where user_id = p_user_id
    and (p_code_hash is null or code_hash = p_code_hash);
$$;

revoke all on function public.store_email_otp_challenge(uuid, text, text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.consume_email_otp_challenge(text, text) from public, anon, authenticated;
revoke all on function public.find_pending_email_otp_user(text) from public, anon, authenticated;
revoke all on function public.clear_email_otp_challenge(uuid, text) from public, anon, authenticated;
grant execute on function public.store_email_otp_challenge(uuid, text, text, timestamptz, integer) to service_role;
grant execute on function public.consume_email_otp_challenge(text, text) to service_role;
grant execute on function public.find_pending_email_otp_user(text) to service_role;
grant execute on function public.clear_email_otp_challenge(uuid, text) to service_role;

notify pgrst, 'reload schema';
