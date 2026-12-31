alter table public.posts drop constraint if exists posts_wallpaper_id_check;
alter table public.posts add constraint posts_wallpaper_id_check
check (wallpaper_id in (
  'black','graphite','midnight','forest','plum','ember','obsidian','grid','stars','aurora','glass','arcs','dunes',
  'sunset','ocean','candy','lavender','mint','coral','lemon','sky','rose','neon','hologram','confetti','clouds',
  'comic','doodle','storybook','pixel','space','floral','marble','rainbow'
));
