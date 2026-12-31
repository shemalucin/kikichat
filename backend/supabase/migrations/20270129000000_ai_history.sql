alter table public.user_ai_settings
  add column if not exists reply_style text not null default 'balanced' check (reply_style in ('short','balanced','detailed')),
  add column if not exists conversation_summary text not null default '' check (char_length(conversation_summary) <= 1500);

create table public.help_ai_conversations (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null,
  messages jsonb not null default '[]'::jsonb check (jsonb_typeof(messages) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index help_ai_conversations_user_idx on public.help_ai_conversations(user_id, updated_at desc);

create table public.ai_interactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  surface text not null check (surface in ('help','companion')),
  category text,
  ok boolean not null,
  latency_ms integer not null,
  created_at timestamptz not null default now()
);
create index ai_interactions_user_idx on public.ai_interactions(user_id, created_at desc);

create table public.help_ticket_status_history (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.help_center_tickets(id) on delete cascade,
  status text not null,
  created_at timestamptz not null default now()
);
create index help_ticket_status_history_idx on public.help_ticket_status_history(ticket_id, created_at);

alter table public.help_ai_conversations enable row level security;
alter table public.ai_interactions enable row level security;
alter table public.help_ticket_status_history enable row level security;
revoke all on public.help_ai_conversations, public.ai_interactions, public.help_ticket_status_history from anon, authenticated;
grant select, delete on public.help_ai_conversations to authenticated;
grant select on public.ai_interactions, public.help_ticket_status_history to authenticated;
grant all on public.help_ai_conversations, public.ai_interactions, public.help_ticket_status_history to service_role;
create policy help_conv_read_own on public.help_ai_conversations for select to authenticated using (user_id = (select auth.uid()));
create policy help_conv_delete_own on public.help_ai_conversations for delete to authenticated using (user_id = (select auth.uid()));
create policy ai_interactions_read_own on public.ai_interactions for select to authenticated using (user_id = (select auth.uid()));
create policy ticket_history_read_own on public.help_ticket_status_history for select to authenticated
  using (exists (select 1 from public.help_center_tickets t where t.id = ticket_id and t.user_id = (select auth.uid())));

create function public.log_help_ticket_status() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.help_ticket_status_history(ticket_id, status) values (new.id, new.status);
  end if;
  return new;
end $$;
revoke execute on function public.log_help_ticket_status() from public, anon, authenticated;
create trigger help_ticket_status_log after insert or update of status on public.help_center_tickets
  for each row execute function public.log_help_ticket_status();
