alter table public.posts
  add column if not exists wallpaper_id text not null default 'black';

alter table public.posts
  drop constraint if exists posts_wallpaper_id_check;

alter table public.posts
  add constraint posts_wallpaper_id_check
  check (wallpaper_id in (
    'black','graphite','midnight','forest','plum','ember','obsidian','grid','stars','aurora','glass','arcs','dunes',
    'sunset','ocean','candy','lavender','mint','coral','lemon','sky','rose','neon','hologram','confetti','clouds',
    'comic','space','floral','marble','rainbow'
  ));

comment on column public.posts.wallpaper_id is 'Shared wallpaper style ID used to render text and media posts consistently.';
