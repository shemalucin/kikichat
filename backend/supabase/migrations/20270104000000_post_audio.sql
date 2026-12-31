alter table public.posts
  add column if not exists audio_track_id text,
  add column if not exists audio_title text,
  add column if not exists audio_artist text,
  add column if not exists audio_artwork_url text,
  add column if not exists audio_stream_url text,
  add column if not exists audio_clip_start_time numeric,
  add column if not exists audio_clip_duration smallint;

alter table public.posts drop constraint if exists posts_audio_metadata_check;
alter table public.posts add constraint posts_audio_metadata_check check (
  (
    audio_track_id is null
    and audio_title is null
    and audio_artist is null
    and audio_artwork_url is null
    and audio_stream_url is null
    and audio_clip_start_time is null
    and audio_clip_duration is null
  )
  or (
    audio_track_id is not null
    and audio_title is not null
    and audio_artist is not null
    and audio_stream_url is not null
    and audio_clip_start_time is not null
    and audio_clip_start_time >= 0
    and audio_clip_duration = 15
  )
);

notify pgrst, 'reload schema';
