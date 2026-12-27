-- Behaviour checks. Run after run.sh: psql -v ON_ERROR_STOP=1 -d rab_test -f chat_test.sql
\set a 'aaaaaaaa-0000-0000-0000-000000000001'
\set b 'bbbbbbbb-0000-0000-0000-000000000002'
\set x 'cccccccc-0000-0000-0000-000000000003'
insert into auth.users (id, email) values (:'a','a@t.io'), (:'b','b@t.io'), (:'x','x@t.io');
insert into follows (follower_id, following_id) values (:'a',:'b'), (:'b',:'a');

create function pg_temp.fails(q text) returns text language plpgsql as $$
begin execute q; return 'NOT BLOCKED: ' || q; exception when others then return 'blocked (' || sqlerrm || ')'; end $$;

set role authenticated;
select set_config('request.uid', :'a', false);
insert into conversations (user1_id, user2_id) values (:'a', :'b');
select id as c from conversations \gset
insert into messages (id, conversation_id, sender_id, content) values ('11111111-1111-1111-1111-111111111111', :'c', :'a', 'hello');

select set_config('request.uid', :'b', false);
select 'inbox unread for b', unread, last_message->>'content' from chat_inbox();
insert into messages (conversation_id, sender_id, content, reply_to_id) values (:'c', :'b', 'hi', '11111111-1111-1111-1111-111111111111');
insert into message_reactions (message_id, user_id, emoji) values ('11111111-1111-1111-1111-111111111111', :'b', '👍');
select 'reaction has conversation', conversation_id = :'c' from message_reactions;
select mark_messages(:'c', true);
select 'b unread after reading', unread from chat_inbox();

select set_config('request.uid', :'a', false);
select pg_temp.fails('delete from messages');
update messages set is_deleted = true where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.fails('update messages set is_deleted = false where id = ''11111111-1111-1111-1111-111111111111''');

select set_config('request.uid', :'x', false);
select 'stranger sees', (select count(*) from messages) messages, (select count(*) from message_reactions) reactions, (select count(*) from chat_inbox()) chats;
select pg_temp.fails(format('insert into messages (conversation_id, sender_id, content) values (%L, %L, %L)', :'c', :'x', 'spam'));
reset role;
