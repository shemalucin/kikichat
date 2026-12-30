-- Isolated fixture only: run against a NEW EMPTY throwaway database, never production.
\set ON_ERROR_STOP on
create role anon; create role authenticated; create role service_role;
create table public.profiles(id uuid primary key);
create table public.content_drafts(id uuid primary key default gen_random_uuid(),user_id uuid references profiles,caption text default '',media_type text default 'text',target_type text default 'post',media_url text,media_urls text[],external_url text,background_style text default 'cyber_dark',audience text default 'followers',wallpaper_id text default 'black',music_data jsonb,sticker_data jsonb,status text default 'draft',scheduled_at timestamptz,published_post_id uuid,published_story_id uuid,last_error text,created_at timestamptz default now(),updated_at timestamptz default now());
create table public.posts(id uuid primary key default gen_random_uuid(),draft_id uuid unique,user_id uuid,caption text,media_type text,media_url text,media_urls text[],external_url text,wallpaper_id text);
create table public.stories(id uuid primary key default gen_random_uuid(),draft_id uuid unique,user_id uuid,caption text,media_type text,media_url text,background_style text,music_data jsonb,sticker_data jsonb,audience text,expires_at timestamptz);
\ir ../supabase/migrations/20270138000000_atomic_draft_publishing.sql
insert into profiles values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
do $$
declare u uuid='00000000-0000-4000-8000-000000000001';d uuid; result jsonb; claimed public.content_drafts; count_before int;
begin
 -- Due image post is claimed and published once, with its wallpaper and gallery.
 insert into content_drafts(user_id,caption,media_type,media_url,media_urls,wallpaper_id,status,scheduled_at) values(u,'photo','image','https://example.com/a.jpg',array['https://example.com/a.jpg','https://example.com/b.jpg'],'orange','scheduled',now()-interval '1 second') returning id into d;
 select * into claimed from claim_due_content_drafts();
 if claimed.id<>d or claimed.wallpaper_id<>'orange' then raise exception 'claim omitted creator fields';end if;
 result=publish_content_draft(d);result=publish_content_draft(d);
 if (select count(*) from posts where draft_id=d)<>1 then raise exception 'duplicate post';end if;
 if (select wallpaper_id from posts where draft_id=d)<>'orange' then raise exception 'wallpaper lost';end if;
 if (select cardinality(media_urls) from posts where draft_id=d)<>2 then raise exception 'gallery lost';end if;
 -- Manual video publishing.
 insert into content_drafts(user_id,caption,media_type,media_url) values(u,'video','video','https://example.com/a.mp4') returning id into d;
 result=publish_content_draft(d,u);if result->>'status'<>'published' then raise exception 'video publish failed';end if;
 -- Scheduled story keeps music, stickers, audience, style and a fresh 24h expiry.
 insert into content_drafts(user_id,caption,target_type,media_type,media_url,music_data,sticker_data,audience,background_style,status,scheduled_at) values(u,'story','story','image','https://example.com/story.jpg','{"id":"song"}','[{"text":"hello"}]','close_friends','none|amber|ember','scheduled',now()-interval '1 second') returning id into d;
 perform claim_due_content_drafts();result=publish_content_draft(d);result=publish_content_draft(d);
 if (select count(*) from stories where draft_id=d)<>1 then raise exception 'duplicate story';end if;
 if not exists(select 1 from stories where draft_id=d and music_data->>'id'='song' and sticker_data->0->>'text'='hello' and audience='close_friends' and background_style='none|amber|ember' and expires_at=now()+interval '24 hours') then raise exception 'story creator fields lost';end if;
 -- A future schedule cannot be claimed or published by the worker early.
 insert into content_drafts(user_id,caption,status,scheduled_at) values(u,'future','scheduled',now()+interval '1 day') returning id into d;
 if exists(select 1 from claim_due_content_drafts() where id=d) then raise exception 'published before scheduled time';end if;
 begin perform publish_content_draft(d);raise exception 'EARLY_SUCCESS';exception when others then if sqlerrm='EARLY_SUCCESS' then raise;end if;end;
 -- Ownership must be checked for immediate publishing.
 begin perform publish_content_draft(d,'00000000-0000-4000-8000-000000000002');raise exception 'OWNER_BYPASS';exception when others then if sqlerrm='OWNER_BYPASS' then raise;end if;end;
 -- UTC offsets represent the same instant.
 if '2027-01-01T12:00:00+02:00'::timestamptz<>'2027-01-01T10:00:00Z'::timestamptz then raise exception 'timezone changed';end if;
 -- Failed publish rolls back its insert and stores a retryable failure.
 insert into content_drafts(user_id,caption,media_type) values(u,'invalid','video') returning id into d;
 select count(*) into count_before from posts;result=publish_content_draft(d,u);
 if result->>'status'<>'failed' or (select count(*) from posts)<>count_before then raise exception 'failure was not atomic';end if;
 update content_drafts set media_url='https://example.com/retry.mp4' where id=d;
 result=publish_content_draft(d,u);if result->>'status'<>'published' then raise exception 'retry failed';end if;
 -- Stale in-flight claim can be recovered after a process crash.
 insert into content_drafts(user_id,caption,status,scheduled_at,updated_at) values(u,'recover','publishing',now()-interval '20 minutes',now()-interval '11 minutes') returning id into d;
 if not exists(select 1 from claim_due_content_drafts() where id=d) then raise exception 'crash recovery failed';end if;
 -- Public callers cannot invoke private publishing RPCs.
 if has_function_privilege('authenticated','public.publish_content_draft(uuid,uuid)','execute') or has_function_privilege('anon','public.claim_due_content_drafts()','execute') then raise exception 'RPC exposed';end if;
 raise notice 'All publishing integration checks passed';
end $$;
