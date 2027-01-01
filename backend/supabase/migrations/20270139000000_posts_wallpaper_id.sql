-- The post composer persists the selected wallpaper with each post.
alter table public.posts add column if not exists wallpaper_id text not null default 'black';
notify pgrst, 'reload schema';
