-- Remove legacy permissive notification policies that bypass the newer
-- system-notification deletion restriction and duplicate UPDATE access.
begin;

drop policy if exists nt_delete_own on public.notifications;
drop policy if exists nt_update_own on public.notifications;

-- Notification records are only available to signed-in owners. Use a scalar
-- subquery for auth.uid() so PostgreSQL can evaluate it once per statement.
alter policy "Users read own notifications"
  on public.notifications
  to authenticated
  using (recipient_id = (select auth.uid()));

alter policy "Users update own notifications"
  on public.notifications
  to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

-- notifications_delete_own remains the only client DELETE policy:
-- system notifications cannot be deleted by the account owner.
commit;
