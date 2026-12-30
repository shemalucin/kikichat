begin;
-- Claims return every creator field, including wallpaper, music and stickers.
drop function if exists public.claim_due_content_drafts();
create function public.claim_due_content_drafts()
returns setof public.content_drafts
language plpgsql security definer set search_path = '' as $$
begin
 return query
 with due as (
  select d.id from public.content_drafts d
  where (d.status = 'scheduled' and d.scheduled_at <= now())
     or (d.status = 'publishing' and d.updated_at < now() - interval '10 minutes')
  order by d.scheduled_at nulls first limit 100 for update skip locked
 ) update public.content_drafts d set status='publishing',updated_at=now(),last_error=null
 from due where d.id=due.id returning d.*;
end $$;
revoke all on function public.claim_due_content_drafts() from public, anon, authenticated;
grant execute on function public.claim_due_content_drafts() to service_role;

-- Row lock + unique draft_id + one transaction prevent duplicate or half-published content.
create or replace function public.publish_content_draft(p_id uuid,p_user_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.content_drafts; content_id uuid;
begin
 select * into d from public.content_drafts where id=p_id for update;
 if not found or (p_user_id is not null and d.user_id <> p_user_id) then raise exception 'Draft not found'; end if;
 if d.status='published' then return to_jsonb(d); end if;
 if p_user_id is null and (d.status<>'publishing' or d.scheduled_at is null or d.scheduled_at>now()) then raise exception 'Draft is not due'; end if;
 if p_user_id is not null and d.status not in ('draft','scheduled','failed') then raise exception 'Draft is already being published'; end if;
 begin
  if d.media_type in ('image','video') and coalesce(d.media_url,d.media_urls[1],'')='' then raise exception 'Media is required'; end if;
  if d.media_type='text' and btrim(d.caption)='' and not (d.target_type='story' and jsonb_typeof(d.sticker_data)='array' and jsonb_array_length(d.sticker_data)>0) then raise exception 'Text is required'; end if;
  if d.target_type='story' then
   if d.media_type not in ('text','image','video','voice') then raise exception 'Unsupported story media'; end if;
   insert into public.stories(draft_id,user_id,media_type,media_url,caption,background_style,music_data,sticker_data,audience,expires_at)
   values(d.id,d.user_id,d.media_type,coalesce(d.media_url,d.media_urls[1]),d.caption,d.background_style,d.music_data,d.sticker_data,d.audience,now()+interval '24 hours')
   on conflict(draft_id) do nothing;
   select id into content_id from public.stories where draft_id=d.id;
   update public.content_drafts set status='published',published_story_id=content_id,last_error=null,updated_at=now() where id=d.id returning * into d;
  else
   if d.media_type='voice' then raise exception 'Voice notes belong in stories'; end if;
   if d.media_type='link' and coalesce(btrim(d.external_url),'')='' then raise exception 'Link is required'; end if;
   insert into public.posts(draft_id,user_id,caption,media_type,media_url,media_urls,external_url,wallpaper_id)
   values(d.id,d.user_id,d.caption,d.media_type,coalesce(d.media_url,d.media_urls[1]),d.media_urls,d.external_url,d.wallpaper_id)
   on conflict(draft_id) do nothing;
   select id into content_id from public.posts where draft_id=d.id;
   update public.content_drafts set status='published',published_post_id=content_id,last_error=null,updated_at=now() where id=d.id returning * into d;
  end if;
 exception when others then
  update public.content_drafts set status='failed',last_error=left(sqlerrm,500),updated_at=now() where id=d.id returning * into d;
 end;
 return to_jsonb(d);
end $$;
revoke all on function public.publish_content_draft(uuid,uuid) from public,anon,authenticated;
grant execute on function public.publish_content_draft(uuid,uuid) to service_role;
-- The authenticated Express API is the only writer; clients cannot forge publishing status.
revoke insert,update,delete on public.content_drafts from authenticated;
notify pgrst,'reload schema';
commit;
