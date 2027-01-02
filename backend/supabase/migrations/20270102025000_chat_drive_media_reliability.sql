begin;

alter table public.messages
  add column if not exists storage_url text,
  add column if not exists duration_seconds smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.messages'::regclass
      and conname = 'messages_duration_seconds_check'
  ) then
    alter table public.messages
      add constraint messages_duration_seconds_check
      check (duration_seconds is null or duration_seconds between 0 and 180) not valid;
  end if;
end
$$;

create table if not exists public.system_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  severity text not null default 'info' check (severity in ('info','success','warning','critical')),
  is_published boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists system_announcements_published_created_idx
  on public.system_announcements(is_published, created_at desc);
alter table public.system_announcements enable row level security;
revoke all on public.system_announcements from anon, authenticated;

-- This is SECURITY INVOKER: posts RLS remains responsible for visibility and block/privacy rules.
create or replace function public.can_view_drive_media(p_asset_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1
    from public.posts p
    where p.moderation_status = 'approved'
      and (
        coalesce(p.media_url, '') like '%' || '/api/drive/google/media/' || p_asset_id::text || '%'
        or exists (
          select 1
          from unnest(coalesce(p.media_urls, array[]::text[])) as media_url
          where media_url like '%' || '/api/drive/google/media/' || p_asset_id::text || '%'
        )
      )
  );
$function$;
revoke all on function public.can_view_drive_media(uuid) from public, anon;
grant execute on function public.can_view_drive_media(uuid) to authenticated;

-- Preserve the existing chat guard, while permitting only registered private Drive
-- assets owned by the sender. Existing user-scoped Storage attachment paths still work.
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
      if new.media_url ~ '^/api/drive/google/media/[0-9a-fA-F-]{36}$' then
        drive_id := substring(new.media_url from '^/api/drive/google/media/([0-9a-fA-F-]{36})$')::uuid;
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
commit;
