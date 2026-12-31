create or replace function public.verify_password_reset_otp(
  p_email text, p_code_hash text, p_reset_token_hash text
)
returns table(status text, user_id uuid)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  challenge public.password_reset_otp_challenges%rowtype;
begin
  select c.* into challenge
  from public.password_reset_otp_challenges as c
  where lower(c.email) = lower(trim(p_email))
  for update;

  if not found then
    return query select 'invalid'::text, null::uuid;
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
    update public.password_reset_otp_challenges as c
    set attempts = c.attempts + 1
    where c.user_id = challenge.user_id;

    if challenge.attempts + 1 >= 5 then
      return query select 'locked'::text, challenge.user_id;
    else
      return query select 'invalid'::text, challenge.user_id;
    end if;
    return;
  end if;

  update public.password_reset_otp_challenges as c
  set verified_at = now(),
      reset_token_hash = p_reset_token_hash,
      reset_token_expires_at = now() + interval '10 minutes'
  where c.user_id = challenge.user_id;

  return query select 'verified'::text, challenge.user_id;
end;
$function$;

revoke all on function public.verify_password_reset_otp(text,text,text) from public, anon, authenticated;
grant execute on function public.verify_password_reset_otp(text,text,text) to service_role;
notify pgrst, 'reload schema';
