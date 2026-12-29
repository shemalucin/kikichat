create or replace function public.can_message(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = 'pg_catalog', 'public', 'pg_temp'
as $function$
  select auth.uid() is not null
    and auth.uid() in (a, b)
    and a <> b
    and not exists (
      select 1 from public.blocks
      where (blocker_id = a and blocked_id = b)
         or (blocker_id = b and blocked_id = a)
    )
    and case coalesce((
      select who_can_message
      from public.user_settings
      where user_id = case when a = auth.uid() then b else a end
    ), 'mutual')
      when 'everyone' then true
      when 'mutual' then exists (
        select 1 from public.follows
        where follower_id = auth.uid()
          and following_id = case when a = auth.uid() then b else a end
      )
      when 'following' then exists (
        select 1 from public.follows
        where follower_id = case when a = auth.uid() then b else a end
          and following_id = auth.uid()
      )
      else false
    end
$function$;
