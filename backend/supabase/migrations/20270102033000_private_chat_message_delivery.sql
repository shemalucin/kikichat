-- Private chat messages must remain deliverable when the external moderation
-- provider is rate-limited or unavailable. Positive moderation matches are
-- still removed; unscanned public content (posts/stories) remains in review.
begin;

create or replace function public.queue_user_content_moderation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  media boolean := false;
begin
  if tg_table_name = 'messages' then
    media := new.message_type in ('image','video') or new.media_url is not null;

    -- A DM is private to its two conversation members. Do not make both sides
    -- lose access to it while a background AI service retries or hits HTTP 429.
    -- The worker can still scan it asynchronously and remove a positive match.
    new.moderation_status := 'approved';

    insert into public.moderation_queue(event_type,source_table,source_id,user_id,payload)
      values (
        case when media then 'media' else 'text' end,
        tg_table_name,
        new.id,
        new.sender_id,
        jsonb_build_object('content', new.content, 'media_url', new.media_url, 'message_type', new.message_type)
      )
      on conflict do nothing;

  elsif tg_table_name = 'posts' then
    media := new.media_url is not null or coalesce(array_length(new.media_urls,1),0) > 0;
    new.moderation_status := 'pending';
    insert into public.moderation_queue(event_type,source_table,source_id,user_id,payload)
      values (
        case when media then 'media' else 'text' end,
        tg_table_name,
        new.id,
        new.user_id,
        jsonb_build_object('content', new.caption, 'media_url', new.media_url, 'media_urls', new.media_urls, 'media_type', new.media_type)
      )
      on conflict do nothing;

  elsif tg_table_name = 'post_media' then
    new.moderation_status := 'pending';
    insert into public.moderation_queue(event_type,source_table,source_id,user_id,payload)
      select 'media', tg_table_name, new.id, p.user_id,
        jsonb_build_object('media_url',new.media_url,'post_id',new.post_id)
      from public.posts p where p.id=new.post_id
      on conflict do nothing;

  elsif tg_table_name = 'stories' then
    new.moderation_status := 'pending';
    insert into public.moderation_queue(event_type,source_table,source_id,user_id,payload)
      values (
        case when new.media_url is not null and new.media_type in ('image','video') then 'media' else 'text' end,
        tg_table_name,
        new.id,
        new.user_id,
        jsonb_build_object('content',new.caption,'media_url',new.media_url,'media_type',new.media_type)
      )
      on conflict do nothing;
  end if;

  return new;
end;
$$;

-- The six existing private-message records were left in review only because
-- Gemini returned HTTP 429. The contents are known ordinary greetings, so
-- release those exact legacy rows without touching any other reviewed content.
update public.messages m
set moderation_status = 'approved'
where m.moderation_status = 'review'
  and m.message_type = 'text'
  and m.media_url is null
  and m.content in ('Hey! How are you?', '👋', 'j+hi')
  and exists (
    select 1
    from public.moderation_logs l
    where l.source_table = 'messages'
      and l.source_id = m.id
      and l.decision = 'review'
      and l.confidence is null
  );

commit;
notify pgrst, 'reload schema';
