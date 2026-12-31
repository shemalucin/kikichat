-- Remove a confirmed duplicate legacy session index.
-- uq_sessions_id and uq_user_sessions_id both index public.user_sessions(id);
-- neither backs a constraint, so retaining one preserves uniqueness.
drop index if exists public.uq_user_sessions_id;
