-- Prevent users from changing ownership, conversation routing, moderation state,
-- or other protected columns through broad table-level UPDATE grants.
revoke update on table public.posts, public.comments, public.replies,
  public.messages, public.chat_group_messages, public.conversation_participants,
  public.chat_group_members from anon, authenticated;

grant update (caption) on table public.posts to authenticated;
grant update (body) on table public.comments, public.replies to authenticated;
grant update (content, is_deleted) on table public.messages to authenticated;
grant update (content, edited_at, deleted_at) on table public.chat_group_messages to authenticated;
grant update (is_pinned, is_muted, last_read_at) on table public.conversation_participants to authenticated;
grant update (role) on table public.chat_group_members to authenticated;
