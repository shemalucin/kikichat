-- Tighten legacy notification deletion and notify users when they are mentioned in post captions.
begin;
drop policy if exists nt_delete_own on public.notifications;

create or replace function public.notify_post_caption_mentions()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.caption is null or new.caption = '' then return new; end if;
  if tg_op = 'UPDATE' and new.caption is not distinct from old.caption then return new; end if;
  insert into public.notifications(recipient_id,actor_id,post_id,type,category,title,body,target_url,metadata)
  select p.id,new.user_id,new.id,'mention','social','You were mentioned',
    'Someone mentioned you in a post.','#/p/'||new.id::text,jsonb_build_object('post_id',new.id)
  from (
    select distinct lower(rtrim(hit[2],'.')) as username
    from regexp_matches(new.caption,'(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,30})','g') as hit
    limit 10
  ) mentioned
  join public.profiles p on lower(p.username)=mentioned.username
  where p.id <> new.user_id;
  return new;
end;
$$;
revoke all on function public.notify_post_caption_mentions() from public,anon,authenticated;
drop trigger if exists posts_caption_mentions on public.posts;
create trigger posts_caption_mentions after insert or update of caption on public.posts
for each row execute function public.notify_post_caption_mentions();
commit;
