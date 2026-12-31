alter table public.chat_group_members add constraint chat_group_members_profile_fkey foreign key(user_id) references public.profiles(id) on delete cascade;
alter table public.chat_group_messages add constraint chat_group_messages_sender_profile_fkey foreign key(sender_id) references public.profiles(id) on delete cascade;
