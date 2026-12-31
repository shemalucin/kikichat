-- Permanently remove Help Center data and backend schema while retaining companion AI telemetry and moderation.
begin;

-- Requests created exclusively by Help Center are removed; other moderation requests remain.
delete from public.ai_action_requests
where ticket_id is not null
   or evidence ->> 'source' = 'help_center_user_submission';

alter table public.ai_action_requests
  drop constraint if exists ai_action_requests_ticket_id_fkey,
  drop column if exists ticket_id;

-- Remove Help Center-only telemetry, but preserve the shared companion telemetry table.
delete from public.ai_interactions where surface = 'help';
alter table public.ai_interactions drop constraint if exists ai_interactions_surface_check;
alter table public.ai_interactions
  add constraint ai_interactions_surface_check check (surface = 'companion');

delete from public.platform_settings where key = 'ai_support_enabled';

drop trigger if exists help_ticket_status_log on public.help_center_tickets;
drop function if exists public.log_help_ticket_status();

drop table if exists public.help_ticket_status_history;
drop table if exists public.help_center_messages;
drop table if exists public.help_center_tickets;
drop table if exists public.help_ai_conversations;

commit;
