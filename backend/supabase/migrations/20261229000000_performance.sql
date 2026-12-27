create index if not exists posts_user_recent on public.posts (user_id, created_at desc);
create index if not exists likes_post on public.likes (post_id);
create index if not exists likes_user_recent on public.likes (user_id, created_at desc);
create index if not exists comments_post on public.comments (post_id, created_at);
create index if not exists replies_post on public.replies (post_id);
create index if not exists saved_posts_post on public.saved_posts (post_id);
create index if not exists saved_posts_user_recent on public.saved_posts (user_id, created_at desc);
create index if not exists notifications_unread on public.notifications (recipient_id) where not read;
create index if not exists messages_sender_recent on public.messages (sender_id, created_at desc);

drop policy if exists nt_update_own on public.notifications;
create policy nt_update_own on public.notifications for update using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);
drop policy if exists nt_delete_own on public.notifications;
create policy nt_delete_own on public.notifications for delete using (auth.uid() = recipient_id);
