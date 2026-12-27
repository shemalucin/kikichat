-- Raise resend capacity while keeping the per-code attempt lockout and cooldown.
alter table public.email_otp_challenges
  drop constraint if exists email_otp_challenges_send_count_check;

alter table public.email_otp_challenges
  add constraint email_otp_challenges_send_count_check
  check (send_count between 1 and 8);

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
       and current_row.send_count >= 8 then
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

create or replace function public.otp_resend_allowance_ready()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select true;
$$;

revoke all on function public.store_email_otp_challenge(uuid, text, text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.otp_resend_allowance_ready() from public, anon, authenticated;
grant execute on function public.store_email_otp_challenge(uuid, text, text, timestamptz, integer) to service_role;
grant execute on function public.otp_resend_allowance_ready() to service_role;

notify pgrst, 'reload schema';
