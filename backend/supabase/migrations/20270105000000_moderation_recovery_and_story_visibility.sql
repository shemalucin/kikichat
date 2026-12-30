-- Let members see their own pending/review posts while others only see approved posts.
drop policy if exists posts_visible_approved on public.posts;
create policy posts_visible_approved
on public.posts
for select
to authenticated
using (
  not public.hidden_from_me(user_id)
  and (
    moderation_status = 'approved'
    or (user_id = (select auth.uid()) and moderation_status in ('pending','review'))
  )
);

-- Let members see their own story while it is awaiting automated moderation.
-- Other members continue to see only approved stories through stories_read.
drop policy if exists stories_read_own_pending on public.stories;
create policy stories_read_own_pending
on public.stories
for select
to authenticated
using (
  user_id = (select auth.uid())
  and expires_at > now()
  and moderation_status in ('pending','review')
);

-- Back off repeated moderation provider failures instead of retrying at a fixed interval.
create or replace function public.claim_moderation_jobs(p_limit integer)
returns setof public.moderation_queue
language sql
security definer
set search_path = ''
as $function$
  update public.moderation_queue q
  set status = 'processing',
      attempts = q.attempts + 1,
      available_at = now() + make_interval(secs => least(3600, (30 * power(2, q.attempts))::integer))
  where q.id in (
    select id
    from public.moderation_queue
    where status in ('pending','failed','processing')
      and available_at <= now()
      and attempts < 8
    order by id
    limit p_limit
    for update skip locked
  )
  returning q.*;
$function$;
