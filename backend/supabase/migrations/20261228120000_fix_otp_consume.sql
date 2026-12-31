-- Already applied to the live project.
do $do$ declare d text; begin
  d := pg_get_functiondef('public.consume_email_otp_challenge(text,text)'::regprocedure);
  execute regexp_replace(d, 'where user_id = challenge\.user_id;', 'where public.email_otp_challenges.user_id = challenge.user_id;', 'g');
end $do$;
