-- Add support for multiple images per post
create table if not exists public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  media_url text not null,
  media_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists post_media_post_idx on public.post_media(post_id, media_order);

alter table public.post_media enable row level security;

drop policy if exists "Post media are public" on public.post_media;
drop policy if exists "Users create post media" on public.post_media;

create policy "Post media are public" on public.post_media for select using (true);
create policy "Users create post media" on public.post_media for insert with check (
  auth.uid() = (select user_id from public.posts where id = post_id)
);

-- Add media_urls array column to posts for easier querying
alter table public.posts add column if not exists media_urls text[];
