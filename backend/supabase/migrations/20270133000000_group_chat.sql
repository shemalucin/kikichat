create schema if not exists private;

create table if not exists public.chat_groups (
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(btrim(name)) between 2 and 60),
 description text not null default '' check(char_length(description)<=500),
 avatar_url text, owner_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table if not exists public.chat_group_members (
 group_id uuid not null references public.chat_groups(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'member' check(role in ('owner','admin','member')),
 joined_at timestamptz not null default now(),last_read_at timestamptz,
 primary key(group_id,user_id)
);
create table if not exists public.chat_group_messages (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.chat_groups(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 content text not null default '' check(char_length(content)<=10000),
 message_type text not null default 'text' check(message_type in ('text','gif','gift','image','video','file')),
 media_path text,gift_key text,
 reply_to_id uuid references public.chat_group_messages(id) on delete set null,
 edited_at timestamptz,deleted_at timestamptz,created_at timestamptz not null default now(),
 constraint chat_group_message_payload check((message_type='gift' and gift_key is not null) or (message_type<>'gift' and gift_key is null))
);
create table if not exists public.chat_group_message_reactions (
 message_id uuid not null references public.chat_group_messages(id) on delete cascade,
 group_id uuid not null references public.chat_groups(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 emoji text not null check(char_length(emoji) between 1 and 16),
 created_at timestamptz not null default now(),primary key(message_id,user_id,emoji)
);
create table if not exists public.chat_gift_catalog (
 gift_key text primary key,title text not null,emoji text not null,animation text not null default 'pop',
 sort_order integer not null default 0,is_active boolean not null default true
);
insert into public.chat_gift_catalog(gift_key,title,emoji,animation,sort_order) values
 ('rose','Rose','🌹','float',1),('heart','Love','💖','pulse',2),('trophy','Trophy','🏆','sparkle',3),
 ('crown','Crown','👑','shine',4),('diamond','Diamond','💎','sparkle',5),('fire','Fire','🔥','flame',6),
 ('bear','Teddy Bear','🧸','bounce',7),('cake','Celebration Cake','🎂','confetti',8),
 ('rocket','Rocket','🚀','launch',9),('star','Super Star','🌟','shine',10)
on conflict(gift_key) do update set title=excluded.title,emoji=excluded.emoji,animation=excluded.animation,sort_order=excluded.sort_order,is_active=true;

create index if not exists chat_group_members_user_idx on public.chat_group_members(user_id,joined_at desc);
create index if not exists chat_group_messages_group_created_idx on public.chat_group_messages(group_id,created_at desc);
create index if not exists chat_group_reactions_group_idx on public.chat_group_message_reactions(group_id,message_id);

create or replace function private.is_chat_group_member(p_group_id uuid,p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.chat_group_members m where m.group_id=p_group_id and m.user_id=p_user_id); $$;
create or replace function private.is_chat_group_admin(p_group_id uuid,p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.chat_group_members m where m.group_id=p_group_id and m.user_id=p_user_id and m.role in ('owner','admin')); $$;
create or replace function private.is_chat_group_owner(p_group_id uuid,p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.chat_groups g where g.id=p_group_id and g.owner_id=p_user_id); $$;
revoke all on function private.is_chat_group_member(uuid,uuid) from public,anon;
revoke all on function private.is_chat_group_admin(uuid,uuid) from public,anon;
revoke all on function private.is_chat_group_owner(uuid,uuid) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.is_chat_group_member(uuid,uuid) to authenticated;
grant execute on function private.is_chat_group_admin(uuid,uuid) to authenticated;
grant execute on function private.is_chat_group_owner(uuid,uuid) to authenticated;

create or replace function public.create_chat_group(p_name text,p_description text default '',p_avatar_url text default null,p_member_ids uuid[] default '{}')
returns uuid language plpgsql security invoker set search_path=''
as $$
declare v_group_id uuid;v_member uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 if char_length(btrim(coalesce(p_name,'')))<2 or char_length(btrim(p_name))>60 then raise exception 'Group name must be 2 to 60 characters';end if;
 if cardinality(coalesce(p_member_ids,'{}'::uuid[]))>100 then raise exception 'A group can have at most 100 invited members';end if;
 insert into public.chat_groups(name,description,avatar_url,owner_id) values(btrim(p_name),coalesce(p_description,''),p_avatar_url,auth.uid()) returning id into v_group_id;
 insert into public.chat_group_members(group_id,user_id,role) values(v_group_id,auth.uid(),'owner');
 foreach v_member in array coalesce(p_member_ids,'{}'::uuid[]) loop
  if v_member<>auth.uid() then insert into public.chat_group_members(group_id,user_id,role) values(v_group_id,v_member,'member') on conflict do nothing;end if;
 end loop;
 return v_group_id;
end;$$;
revoke all on function public.create_chat_group(text,text,text,uuid[]) from public,anon;
grant execute on function public.create_chat_group(text,text,text,uuid[]) to authenticated;

alter table public.chat_groups enable row level security;
alter table public.chat_group_members enable row level security;
alter table public.chat_group_messages enable row level security;
alter table public.chat_group_message_reactions enable row level security;
alter table public.chat_gift_catalog enable row level security;

drop policy if exists "Members can read their groups" on public.chat_groups;
create policy "Members can read their groups" on public.chat_groups for select to authenticated using(private.is_chat_group_member(id));
drop policy if exists "Users can create groups they own" on public.chat_groups;
create policy "Users can create groups they own" on public.chat_groups for insert to authenticated with check(owner_id=(select auth.uid()));
drop policy if exists "Owners can update groups" on public.chat_groups;
create policy "Owners can update groups" on public.chat_groups for update to authenticated using(private.is_chat_group_admin(id)) with check(private.is_chat_group_admin(id));
drop policy if exists "Owners can delete groups" on public.chat_groups;
create policy "Owners can delete groups" on public.chat_groups for delete to authenticated using(owner_id=(select auth.uid()));

drop policy if exists "Members can read group membership" on public.chat_group_members;
create policy "Members can read group membership" on public.chat_group_members for select to authenticated using(private.is_chat_group_member(group_id));
drop policy if exists "Admins can add members" on public.chat_group_members;
create policy "Admins can add members" on public.chat_group_members for insert to authenticated with check(private.is_chat_group_admin(group_id));
drop policy if exists "Owners bootstrap their own membership" on public.chat_group_members;
create policy "Owners bootstrap their own membership" on public.chat_group_members for insert to authenticated with check(user_id=(select auth.uid()) and role='owner' and private.is_chat_group_owner(group_id));
drop policy if exists "Admins can update member roles" on public.chat_group_members;
create policy "Admins can update member roles" on public.chat_group_members for update to authenticated using(private.is_chat_group_admin(group_id)) with check(private.is_chat_group_admin(group_id));
drop policy if exists "Admins or members can leave" on public.chat_group_members;
create policy "Admins or members can leave" on public.chat_group_members for delete to authenticated using(user_id=(select auth.uid()) or private.is_chat_group_admin(group_id));

drop policy if exists "Members can read group messages" on public.chat_group_messages;
create policy "Members can read group messages" on public.chat_group_messages for select to authenticated using(private.is_chat_group_member(group_id));
drop policy if exists "Members can send group messages" on public.chat_group_messages;
create policy "Members can send group messages" on public.chat_group_messages for insert to authenticated with check(sender_id=(select auth.uid()) and private.is_chat_group_member(group_id));
drop policy if exists "Authors can edit or admins can moderate group messages" on public.chat_group_messages;
create policy "Authors can edit or admins can moderate group messages" on public.chat_group_messages for update to authenticated using(sender_id=(select auth.uid()) or private.is_chat_group_admin(group_id)) with check(sender_id=(select auth.uid()) or private.is_chat_group_admin(group_id));
drop policy if exists "Authors or admins can delete group messages" on public.chat_group_messages;
create policy "Authors or admins can delete group messages" on public.chat_group_messages for delete to authenticated using(sender_id=(select auth.uid()) or private.is_chat_group_admin(group_id));

drop policy if exists "Members can read group reactions" on public.chat_group_message_reactions;
create policy "Members can read group reactions" on public.chat_group_message_reactions for select to authenticated using(private.is_chat_group_member(group_id));
drop policy if exists "Members can react in groups" on public.chat_group_message_reactions;
create policy "Members can react in groups" on public.chat_group_message_reactions for insert to authenticated with check(user_id=(select auth.uid()) and private.is_chat_group_member(group_id));
drop policy if exists "Users can remove own group reactions" on public.chat_group_message_reactions;
create policy "Users can remove own group reactions" on public.chat_group_message_reactions for delete to authenticated using(user_id=(select auth.uid()));

drop policy if exists "Authenticated users can view gift catalog" on public.chat_gift_catalog;
create policy "Authenticated users can view gift catalog" on public.chat_gift_catalog for select to authenticated using(is_active);

grant select,insert,update,delete on public.chat_groups to authenticated;
grant select,insert,update,delete on public.chat_group_members to authenticated;
grant select,insert,update,delete on public.chat_group_messages to authenticated;
grant select,insert,delete on public.chat_group_message_reactions to authenticated;
grant select on public.chat_gift_catalog to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('group-chat-media','group-chat-media',false,26214400,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict(id) do update set public=false,file_size_limit=26214400,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Group members can read group media" on storage.objects;
create policy "Group members can read group media" on storage.objects for select to authenticated using(bucket_id='group-chat-media' and private.is_chat_group_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "Group members can upload group media" on storage.objects;
create policy "Group members can upload group media" on storage.objects for insert to authenticated with check(bucket_id='group-chat-media' and (storage.foldername(name))[2]=(select auth.uid())::text and private.is_chat_group_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "Owners can remove group media" on storage.objects;
create policy "Owners can remove group media" on storage.objects for delete to authenticated using(bucket_id='group-chat-media' and ((storage.foldername(name))[2]=(select auth.uid())::text or private.is_chat_group_admin(((storage.foldername(name))[1])::uuid)));
do $$ begin alter publication supabase_realtime add table public.chat_group_messages; exception when duplicate_object then null; end $$;

alter table public.chat_group_members add constraint chat_group_members_profile_fkey foreign key(user_id) references public.profiles(id) on delete cascade;
alter table public.chat_group_messages add constraint chat_group_messages_sender_profile_fkey foreign key(sender_id) references public.profiles(id) on delete cascade;
