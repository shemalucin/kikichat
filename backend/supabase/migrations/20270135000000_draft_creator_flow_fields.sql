begin;
alter table public.content_drafts
  add column if not exists wallpaper_id text not null default 'black',
  add column if not exists music_data jsonb,
  add column if not exists sticker_data jsonb;
alter table public.content_drafts drop constraint if exists content_drafts_media_type_check;
alter table public.content_drafts add constraint content_drafts_media_type_check check(media_type in ('text','image','video','link','voice'));
notify pgrst,'reload schema';
commit;