-- Safe to run more than once.
alter table public.posts add column if not exists wallpaper_id text not null default 'black';
alter table public.posts drop constraint if exists posts_media_type_check;
alter table public.posts add constraint posts_media_type_check check (media_type in ('image','video','link','text'));
-- Duplicates of posts_user_recent, likes_post and comments_post: they only slow writes.
create index if not exists posts_user_recent on public.posts (user_id, created_at desc);
create index if not exists likes_post on public.likes (post_id);
create index if not exists comments_post on public.comments (post_id, created_at);
drop index if exists public.posts_user_idx;
drop index if exists public.likes_post_idx;
drop index if exists public.comments_post_idx;
notify pgrst, 'reload schema';
