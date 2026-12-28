-- Make chat RLS explicitly authenticated and evaluate membership against the
-- conversation row itself. This avoids relying on a SECURITY DEFINER membership
-- wrapper in the INSERT policy while preserving follow/block/message preferences.
begin;

drop policy if exists chat_read on public.conversations;
create policy chat_read
  on public.conversations
  for select to authenticated
  using ((select auth.uid()) in (user1_id, user2_id));

drop policy if exists chat_create on public.conversations;
create policy chat_create
  on public.conversations
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (select auth.uid()) in (user1_id, user2_id)
    and user1_id <> user2_id
    and public.can_message(user1_id, user2_id)
  );

drop policy if exists msg_read on public.messages;
create policy msg_read
  on public.messages
  for select to authenticated
  using (exists (
    select 1
    from public.conversations c
    where c.id = conversation_id
      and (select auth.uid()) in (c.user1_id, c.user2_id)
  ));

drop policy if exists msg_send on public.messages;
create policy msg_send
  on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1
      from public.conversations c
      where c.id = conversation_id
        and (select auth.uid()) in (c.user1_id, c.user2_id)
        and public.can_message(c.user1_id, c.user2_id)
    )
  );

drop policy if exists msg_change on public.messages;
create policy msg_change
  on public.messages
  for update to authenticated
  using (sender_id = (select auth.uid()))
  with check (sender_id = (select auth.uid()));

commit;
notify pgrst, 'reload schema';