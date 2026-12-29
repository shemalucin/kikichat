begin;

create table if not exists public.saved_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 48),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name),
  unique (id, user_id)
);

create table if not exists public.saved_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('post','video','spotlight','song')),
  item_id text not null check (char_length(trim(item_id)) between 1 and 512),
  collection_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, item_type, item_id),
  foreign key (collection_id, user_id) references public.saved_collections(id, user_id) on delete set null (collection_id)
);

create index if not exists saved_items_user_created_idx on public.saved_items(user_id, created_at desc);
create index if not exists saved_items_collection_idx on public.saved_items(collection_id, created_at desc);

alter table public.saved_collections enable row level security;
alter table public.saved_items enable row level security;

drop policy if exists "Users manage own saved collections" on public.saved_collections;
create policy "Users manage own saved collections" on public.saved_collections
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own saved items" on public.saved_items;
create policy "Users manage own saved items" on public.saved_items
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.saved_collections to authenticated;
grant select, insert, update, delete on public.saved_items to authenticated;

commit;