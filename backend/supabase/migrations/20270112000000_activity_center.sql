-- Activity Center: comment likes, mentions, previews, cleanup on undo and a grouped feed.
-- Run AFTER every earlier migration. Safe to run again.
begin;

-- 1. What each notification points at -----------------------------------------
-- comment_id is the top comment of the thread, reply_id the reply inside it (if any).
alter table public.notifications
  add column if not exists comment_id uuid references public.comments(id) on delete cascade,
  add column if not exists reply_id uuid references public.replies(id) on delete cascade;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like','comment','follow','reply','comment_like','mention')) not valid;
create index if not exists notifications_comment_idx on public.notifications (comment_id) where comment_id is not null;
create index if not exists notifications_reply_idx on public.notifications (reply_id) where reply_id is not null;

-- Older comment notices get their preview back: a notice and its comment were written
-- in the same transaction, so their timestamps are identical.
update public.notifications n set comment_id = c.id from public.comments c
  where n.type = 'comment' and n.comment_id is null
    and c.post_id = n.post_id and c.user_id = n.actor_id and c.created_at = n.created_at;
update public.notifications n set comment_id = r.comment_id, reply_id = r.id from public.replies r
  where n.type = 'reply' and n.reply_id is null
    and r.post_id = n.post_id and r.user_id = n.actor_id and r.created_at = n.created_at;

-- 2. Creating notifications ----------------------------------------------------
create or replace function public.create_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  actor uuid;
  post uuid;
  thread uuid;
  answer uuid;
  kind text;
  words text;
begin
  if tg_table_name = 'follows' then
    target := new.following_id; actor := new.follower_id; kind := 'follow';
  elsif tg_table_name = 'likes' then
    actor := new.user_id; post := new.post_id; kind := 'like';
    select p.user_id into target from public.posts p where p.id = new.post_id;
  elsif tg_table_name = 'comment_likes' then
    actor := new.user_id; thread := new.comment_id; kind := 'comment_like';
    select c.user_id, c.post_id into target, post from public.comments c where c.id = new.comment_id;
  elsif tg_table_name = 'comments' then
    actor := new.user_id; post := new.post_id; thread := new.id; words := new.body; kind := 'comment';
    select p.user_id into target from public.posts p where p.id = new.post_id;
  else
    actor := new.user_id; post := new.post_id; thread := new.comment_id; answer := new.id; words := new.body; kind := 'reply';
    select c.user_id into target from public.comments c where c.id = new.comment_id;
  end if;

  -- Nobody is told about their own actions.
  if target is not null and target <> actor then
    -- Liking or following again replaces the old notice instead of piling up.
    if kind in ('like', 'comment_like', 'follow') then
      delete from public.notifications n
      where n.recipient_id = target and n.actor_id = actor and n.type = kind
        and n.post_id is not distinct from post and n.comment_id is not distinct from thread;
    end if;
    insert into public.notifications (recipient_id, actor_id, post_id, comment_id, reply_id, type)
    values (target, actor, post, thread, answer, kind);
  end if;

  -- @username in a comment or reply. Whoever was told above is not told twice.
  if words is not null then
    insert into public.notifications (recipient_id, actor_id, post_id, comment_id, reply_id, type)
    select p.id, actor, post, thread, answer, 'mention'
    from (
      select distinct lower(rtrim(hit[2], '.')) as name
      from regexp_matches(words, '(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,30})', 'g') as hit
      limit 10
    ) named
    join public.profiles p on lower(p.username) = named.name
    where p.id <> actor and p.id is distinct from target;
  end if;
  return new;
end;
$$;

drop trigger if exists notify_comment_like on public.comment_likes;
create trigger notify_comment_like after insert on public.comment_likes
  for each row execute function public.create_notification();

-- 3. Undoing an action takes its notification away ------------------------------
create or replace function public.remove_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'follows' then
    delete from public.notifications n
    where n.type = 'follow' and n.actor_id = old.follower_id and n.recipient_id = old.following_id;
  elsif tg_table_name = 'likes' then
    delete from public.notifications n
    where n.type = 'like' and n.actor_id = old.user_id and n.post_id = old.post_id;
  else
    delete from public.notifications n
    where n.type = 'comment_like' and n.actor_id = old.user_id and n.comment_id = old.comment_id;
  end if;
  return old;
end;
$$;
drop trigger if exists unnotify_like on public.likes;
drop trigger if exists unnotify_comment_like on public.comment_likes;
drop trigger if exists unnotify_follow on public.follows;
create trigger unnotify_like after delete on public.likes for each row execute function public.remove_notification();
create trigger unnotify_comment_like after delete on public.comment_likes for each row execute function public.remove_notification();
create trigger unnotify_follow after delete on public.follows for each row execute function public.remove_notification();

-- 4. Settings, blocks and self-notifications -----------------------------------
create or replace function public.filter_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare s user_settings;
begin
  if new.actor_id = new.recipient_id then return null; end if;
  select * into s from user_settings where user_id = new.recipient_id;
  if (new.type = 'follow' and not s.notify_follows)
     or (new.type in ('like', 'comment_like') and not s.notify_likes)
     or (new.type in ('comment', 'reply', 'mention') and not s.notify_comments)
     or exists(select 1 from blocks where (blocker_id = new.recipient_id and blocked_id = new.actor_id)
                                       or (blocker_id = new.actor_id and blocked_id = new.recipient_id))
  then return null; end if;
  return new;
end $$;

create or replace function public.clear_notifications_on_block() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where (recipient_id = new.blocker_id and actor_id = new.blocked_id)
    or (recipient_id = new.blocked_id and actor_id = new.blocker_id);
  return new;
end $$;
drop trigger if exists clear_notifications_on_block on public.blocks;
create trigger clear_notifications_on_block after insert on public.blocks
  for each row execute function public.clear_notifications_on_block();
-- Notices left over from before these rules.
delete from public.notifications n where n.actor_id = n.recipient_id or exists(
  select 1 from public.blocks b where (b.blocker_id = n.recipient_id and b.blocked_id = n.actor_id)
                                   or (b.blocker_id = n.actor_id and b.blocked_id = n.recipient_id));

-- 5. The feed: likes of one post (or one comment) arrive as a single row -------
create or replace function public.activity_feed(p_limit int default 40)
returns table (
  key text, type text, post_id uuid, comment_id uuid, reply_id uuid, ids uuid[],
  actors jsonb, actor_count bigint, preview text, post jsonb, created_at timestamptz, unread boolean
)
language sql stable security invoker set search_path = public as $$
  with mine as (
    select n.id, n.actor_id, n.read, n.created_at,
      case n.type
        when 'like' then 'like:' || n.post_id
        when 'comment_like' then 'comment_like:' || n.comment_id
        else n.id::text
      end as grp
    from notifications n
    join profiles a on a.id = n.actor_id
    where n.recipient_id = auth.uid()
  ),
  grouped as (
    select m.grp, max(m.created_at) as latest, bool_or(not m.read) as unread,
      array_agg(m.id) as ids, count(distinct m.actor_id) as people,
      (array_agg(m.id order by m.created_at desc, m.id))[1] as newest
    from mine m
    group by m.grp
    order by latest desc
    limit least(greatest(p_limit, 1), 200)
  )
  select g.grp, n.type, n.post_id, n.comment_id, n.reply_id, g.ids,
    (select jsonb_agg(jsonb_build_object('id', t.id, 'username', t.username, 'full_name', t.full_name, 'avatar_url', t.avatar_url) order by t.at desc)
       from (
         select p.id, p.username, p.full_name, p.avatar_url, max(m.created_at) as at
         from mine m join profiles p on p.id = m.actor_id
         where m.grp = g.grp
         group by p.id, p.username, p.full_name, p.avatar_url
         order by at desc limit 2
       ) t),
    g.people,
    left(coalesce(r.body, c.body), 140),
    case when po.id is not null then jsonb_build_object(
      'id', po.id, 'media_type', po.media_type, 'media_url', po.media_url, 'media_urls', po.media_urls,
      'thumbnail_url', po.thumbnail_url, 'external_url', po.external_url, 'caption', left(po.caption, 80)) end,
    g.latest, g.unread
  from grouped g
  join notifications n on n.id = g.newest
  left join comments c on c.id = n.comment_id
  left join replies r on r.id = n.reply_id
  left join posts po on po.id = n.post_id
  order by g.latest desc
$$;
revoke all on function public.activity_feed(int) from public, anon;
grant execute on function public.activity_feed(int) to authenticated;

commit;
notify pgrst, 'reload schema';
