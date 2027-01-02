create or replace function public.guard_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  drive_id uuid;
  registered boolean;
begin
  if tg_op = 'INSERT' then
    if length(trim(coalesce(new.content, ''))) = 0 and new.media_url is null then
      raise exception 'Empty message';
    end if;

    if new.media_url is not null then
      if new.media_url ~ '^(/api/drive/google/media/|https?://[^/]+/api/drive/google/media/)[0-9a-fA-F-]{36}([?#].*)?$' then
        drive_id := (regexp_match(new.media_url, '/api/drive/google/media/([0-9a-fA-F-]{36})'))[1]::uuid;
        select exists (
          select 1 from public.drive_media_assets d
          where d.id = drive_id and d.user_id = new.sender_id and d.is_private = true
        ) into registered;
        if not registered then raise exception 'Invalid Drive attachment'; end if;
      elsif new.media_url not like new.conversation_id::text || '/' || new.sender_id::text || '/%' then
        raise exception 'Invalid attachment';
      end if;
    end if;

    if new.reply_to_id is not null and not exists (
      select 1 from public.messages where id = new.reply_to_id and conversation_id = new.conversation_id
    ) then raise exception 'Invalid reply'; end if;

    if (select count(*) from public.messages
        where sender_id = new.sender_id and created_at > now() - interval '10 seconds') >= 15 then
      raise exception 'You are sending too fast';
    end if;
  elsif new.is_deleted then
    new.content := '';
    new.media_url := null;
    new.storage_url := null;
    new.attachment_name := null;
    new.duration_seconds := null;
  elsif new.content is distinct from old.content then
    if old.is_deleted or not public.chat_open(old.conversation_id) or length(trim(new.content)) = 0 then
      raise exception 'Cannot edit';
    end if;
    new.is_edited := true;
    new.updated_at := now();
  end if;
  return new;
end;
$function$;
notify pgrst, 'reload schema';