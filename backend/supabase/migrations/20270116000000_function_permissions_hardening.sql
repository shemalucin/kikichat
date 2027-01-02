-- Harden the live KikiChat function ACLs without referring to retired functions.
-- This migration was missing from the live Supabase migration history. The old
-- draft referenced several functions that no longer exist in the live schema;
-- only functions confirmed in the live database are included here.
begin;

-- Trigger-only functions: their triggers still execute normally, but clients
-- must not be able to invoke them as RPCs.
revoke all on function public.bump_conversation() from public, anon, authenticated;
revoke all on function public.clear_notifications_on_block() from public, anon, authenticated;
revoke all on function public.create_notification() from public, anon, authenticated;
revoke all on function public.filter_notification() from public, anon, authenticated;
revoke all on function public.guard_message() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.remove_notification() from public, anon, authenticated;
revoke all on function public.set_reaction_conversation() from public, anon, authenticated;
revoke all on function public.unfollow_on_block() from public, anon, authenticated;
revoke all on function public.keep_deleted() from public, anon, authenticated;
revoke all on function public.restore_chat_inbox_on_message() from public, anon, authenticated;

-- Event-trigger helper: only the database owner should be able to execute it.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

-- RLS helper functions: signed-in users only. Their SECURITY DEFINER behavior
-- is used by row-level security predicates and their bodies validate auth.uid().
revoke all on function public.can_message(uuid,uuid) from public, anon;
grant execute on function public.can_message(uuid,uuid) to authenticated;
revoke all on function public.can_see_story(uuid,text) from public, anon;
grant execute on function public.can_see_story(uuid,text) to authenticated;
revoke all on function public.chat_member(uuid) from public, anon;
grant execute on function public.chat_member(uuid) to authenticated;
revoke all on function public.chat_open(uuid) from public, anon;
grant execute on function public.chat_open(uuid) to authenticated;
revoke all on function public.hidden_from_me(uuid) from public, anon;
grant execute on function public.hidden_from_me(uuid) to authenticated;
revoke all on function public.is_mutual(uuid,uuid) from public, anon;
grant execute on function public.is_mutual(uuid,uuid) to authenticated;
revoke all on function public.story_blocked(uuid) from public, anon;
grant execute on function public.story_blocked(uuid) to authenticated;

-- Authenticated app RPCs. These functions either scope their writes to auth.uid()
-- or apply membership checks; keep them available to authenticated clients only.
revoke all on function public.chat_inbox() from public, anon;
grant execute on function public.chat_inbox() to authenticated;
alter function public.chat_inbox() security invoker;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.mark_delivered() from public, anon;
grant execute on function public.mark_delivered() to authenticated;
revoke all on function public.mark_messages(uuid,boolean) from public, anon;
grant execute on function public.mark_messages(uuid,boolean) to authenticated;
revoke all on function public.record_view(uuid) from public, anon;
grant execute on function public.record_view(uuid) to authenticated;
revoke all on function public.search_profiles(text,integer) from public, anon;
grant execute on function public.search_profiles(text,integer) to authenticated;
revoke all on function public.spotlight_reels(text,text,integer,integer) from public, anon;
grant execute on function public.spotlight_reels(text,text,integer,integer) to authenticated;
revoke all on function public.story_poll(uuid) from public, anon;
grant execute on function public.story_poll(uuid) to authenticated;
revoke all on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;
revoke all on function public.trending_posts(integer,boolean) from public, anon;
grant execute on function public.trending_posts(integer,boolean) to authenticated;

-- Pin SECURITY DEFINER search paths for functions that access public objects.
alter function public.bump_conversation() set search_path = public, pg_temp;
alter function public.can_message(uuid,uuid) set search_path = public, pg_temp;
alter function public.can_see_story(uuid,text) set search_path = public, pg_temp;
alter function public.chat_member(uuid) set search_path = public, pg_temp;
alter function public.chat_open(uuid) set search_path = public, pg_temp;
alter function public.clear_notifications_on_block() set search_path = public, pg_temp;
alter function public.delete_my_account() set search_path = public, pg_temp;
alter function public.filter_notification() set search_path = public, pg_temp;
alter function public.guard_message() set search_path = public, pg_temp;
alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.hidden_from_me(uuid) set search_path = public, pg_temp;
alter function public.is_mutual(uuid,uuid) set search_path = public, pg_temp;
alter function public.remove_notification() set search_path = public, pg_temp;
alter function public.set_reaction_conversation() set search_path = public, pg_temp;
alter function public.story_blocked(uuid) set search_path = public, pg_temp;
alter function public.story_poll(uuid) set search_path = public, pg_temp;
alter function public.unfollow_on_block() set search_path = public, pg_temp;

commit;
notify pgrst, 'reload schema';
