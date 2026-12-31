alter table public.posts drop constraint if exists posts_media_type_check;
alter table public.posts add constraint posts_media_type_check check (media_type in ('image','video','link','text'));
alter table public.posts drop constraint if exists posts_text_length;
alter table public.posts add constraint posts_text_length check (media_type <> 'text' or length(trim(caption)) between 1 and 2000);
