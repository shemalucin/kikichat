begin;

-- Keep media in Supabase Storage and social records in Postgres.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('post-media', 'post-media', true, 104857600, array[
    'image/jpeg','image/png','image/webp','image/gif',
    'video/mp4','video/webm','video/quicktime','video/x-m4v','video/3gpp',
    'video/x-msvideo','video/mpeg','video/ogg','video/x-matroska',
    'audio/wav','audio/x-wav','audio/mpeg','audio/mp4','audio/ogg'
  ]::text[]),
  ('stories-media', 'stories-media', true, 26214400, array[
    'image/jpeg','image/png','image/webp',
    'video/mp4','video/webm','audio/webm','audio/ogg','audio/mp4'
  ]::text[]),
  ('avatars', 'avatars', true, 5242880, array[
    'image/jpeg','image/png','image/webp'
  ]::text[])
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Post media is publicly readable for public feed playback, but every upload,
-- replacement and deletion is restricted to the signed-in owner's folder.
drop policy if exists "Public post media" on storage.objects;
drop policy if exists "Users upload post media" on storage.objects;
drop policy if exists "Users update post media" on storage.objects;
drop policy if exists "Users delete post media" on storage.objects;
create policy "Public post media"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'post-media');
create policy "Users upload post media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users update post media"
  on storage.objects for update to authenticated
  using (bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users delete post media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Story media reads are served by a public bucket; audience privacy is still
-- enforced by RLS on public.stories. Writes remain owner-scoped.
drop policy if exists stories_media_own on storage.objects;
drop policy if exists stories_media_public_read on storage.objects;
drop policy if exists stories_media_owner_insert on storage.objects;
drop policy if exists stories_media_owner_update on storage.objects;
drop policy if exists stories_media_owner_delete on storage.objects;
create policy stories_media_public_read
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'stories-media');
create policy stories_media_owner_insert
  on storage.objects for insert to authenticated
  with check (bucket_id = 'stories-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy stories_media_owner_update
  on storage.objects for update to authenticated
  using (bucket_id = 'stories-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'stories-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy stories_media_owner_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'stories-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Avatars are publicly readable for profiles, while writes are owner-scoped.
drop policy if exists "Public avatars" on storage.objects;
drop policy if exists "Users upload avatars" on storage.objects;
drop policy if exists "Users update avatars" on storage.objects;
drop policy if exists "Users delete avatars" on storage.objects;
create policy "Public avatars"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');
create policy "Users upload avatars"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users update avatars"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users delete avatars"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
