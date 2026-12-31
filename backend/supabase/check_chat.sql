-- Paste into Supabase > SQL Editor and Run. It only reads. Every row should say true.
select 'messages has the attachment columns' as check,
  (select count(*) = 4 from information_schema.columns where table_schema = 'public' and table_name = 'messages' and column_name in ('attachment_name','mime_type','file_size','opened_at')) as ok
union all select 'the app may send messages', coalesce(has_column_privilege('authenticated', to_regclass('public.messages'), (select attnum from pg_attribute where attrelid = to_regclass('public.messages') and attname = 'id'), 'INSERT'), false)
union all select 'chat list function exists', to_regprocedure('public.chat_inbox()') is not null
union all select 'can_message function exists', to_regprocedure('public.can_message(uuid,uuid)') is not null
union all select 'attachment storage bucket exists', exists (select 1 from storage.buckets where id = 'chat-attachments')
union all select 'attachment upload rule exists', exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'Conversation members can upload attachments')
union all select 'live updates are on', exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages');
