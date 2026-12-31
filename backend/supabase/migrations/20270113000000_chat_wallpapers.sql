-- Chat wallpapers: private to each person. Safe to run again.
create table if not exists public.chat_wallpapers (
  user_id uuid not null references public.profiles(id) on delete cascade,
  scope text not null check (char_length(scope) between 3 and 36), -- 'all' or the other person's id
  wallpaper text not null check (char_length(wallpaper) <= 30),
  primary key (user_id, scope)
);
alter table public.chat_wallpapers enable row level security;
drop policy if exists own_wallpapers on public.chat_wallpapers;
create policy own_wallpapers on public.chat_wallpapers for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.chat_wallpapers to authenticated;
notify pgrst, 'reload schema';
