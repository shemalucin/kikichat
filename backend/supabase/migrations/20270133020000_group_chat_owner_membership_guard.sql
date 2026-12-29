drop policy if exists "Admins or members can leave" on public.chat_group_members;
create policy "Admins or members can leave" on public.chat_group_members for delete to authenticated
using (
 (user_id=(select auth.uid()) and not private.is_chat_group_owner(group_id))
 or private.is_chat_group_admin(group_id)
);
