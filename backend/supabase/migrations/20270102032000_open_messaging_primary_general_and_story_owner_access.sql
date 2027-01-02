begin;

create table if not exists public.chat_inbox_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  peer_id uuid not null references public.profiles(id) on delete cascade,
  folder text not null default 'primary' check (folder in ('primary','general')),
  hidden_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, peer_id),
  check (user_id <> peer_id)
);
alter table public.chat_inbox_preferences enable row level security;
drop policy if exists chat_inbox_preferences_owner_all on public.chat_inbox_preferences;
create policy chat_inbox_preferences_owner_all on public.chat_inbox_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.chat_inbox_preferences to authenticated;

create index if not exists chat_inbox_preferences_visible_idx
  on public.chat_inbox_preferences(user_id, folder) where hidden_at is null;

create or replace function public.can_message(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() in (a,b)
   and a <> b
   and not exists (
     select 1 from public.blocks
     where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a)
   )
   and coalesce((
     select who_can_message from public.user_settings
     where user_id = case when a=auth.uid() then b else a end
   ), 'everyone') <> 'none'
$$;

create or replace function public.chat_inbox()
returns table(conversation_id uuid, person_id uuid, last_message jsonb, unread bigint)
language sql stable set search_path = public as $$
  select c.id,
    case when c.user1_id = auth.uid() then c.user2_id else c.user1_id end,
    to_jsonb(m),
    (select count(*) from public.messages u where u.conversation_id=c.id
      and u.sender_id <> auth.uid() and u.opened_at is null and not u.is_deleted)
  from public.conversations c
  left join public.messages m on m.id=c.last_message_id
  where (c.user1_id=auth.uid() or c.user2_id=auth.uid())
    and not exists (
      select 1 from public.chat_inbox_preferences p
      where p.user_id=auth.uid()
        and p.peer_id=case when c.user1_id=auth.uid() then c.user2_id else c.user1_id end
        and p.hidden_at is not null
    )
  order by c.updated_at desc
$$;

create or replace function public.restore_chat_inbox_on_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare p1 uuid; p2 uuid;
begin
  select user1_id,user2_id into p1,p2 from public.conversations where id=new.conversation_id;
  insert into public.chat_inbox_preferences(user_id,peer_id,folder,hidden_at,updated_at)
  values (p1,p2,'primary',null,now()),(p2,p1,'primary',null,now())
  on conflict (user_id,peer_id) do update
    set folder='primary', hidden_at=null, updated_at=now();
  return new;
end $$;
drop trigger if exists restore_chat_inbox_after_message on public.messages;
create trigger restore_chat_inbox_after_message
  after insert on public.messages for each row execute function public.restore_chat_inbox_on_message();

-- Let a story's owner inspect their own uploaded image while it is awaiting moderation.
drop policy if exists stories_read on public.stories;
create policy stories_read on public.stories for select to authenticated
using (
  (moderation_status='approved' and expires_at>now() and public.can_see_story(user_id,audience))
  or user_id=(select auth.uid())
);

drop policy if exists stories_private_authorized_read on storage.objects;
create policy stories_private_authorized_read on storage.objects for select to authenticated
using (
  bucket_id='stories-media-private'
  and (
    (storage.foldername(name))[1]=(select auth.uid())::text
    or exists (
      select 1 from public.stories s
      where s.media_url='storage://stories-media-private/' || name
        and s.moderation_status='approved'
        and s.expires_at>now()
        and public.can_see_story(s.user_id,s.audience)
    )
    or exists (
      select 1 from public.content_drafts d
      where d.user_id=(select auth.uid()) and d.target_type='story'
        and ('storage://stories-media-private/' || name=d.media_url
          or 'storage://stories-media-private/' || name=any(coalesce(d.media_urls,array[]::text[])))
    )
  )
);

notify pgrst,'reload schema';
commit;