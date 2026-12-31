create or replace function public.my_account_is_active()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.profiles p where p.id = auth.uid() and p.account_status = 'active') $$;
revoke execute on function public.my_account_is_active() from public, anon;
grant execute on function public.my_account_is_active() to authenticated;

drop policy msg_read on public.messages;
create policy msg_read on public.messages for select to authenticated using (
  (moderation_status = 'approved' or (sender_id = (select auth.uid()) and moderation_status <> 'removed'))
  and exists (select 1 from public.conversations c where c.id = messages.conversation_id
              and (select auth.uid()) in (c.user1_id, c.user2_id))
  and (select public.my_account_is_active())
);

-- Text messages: deliver at once, still queued for review. Media stays pending.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.queue_user_content_moderation()'::regprocedure);
  n := regexp_replace(d, 'new\.moderation_status := ''pending'';',
       'new.moderation_status := case when media then ''pending'' else ''approved'' end;');
  if n = d then raise exception 'moderation function not changed'; end if;
  execute n;
end $do$;
