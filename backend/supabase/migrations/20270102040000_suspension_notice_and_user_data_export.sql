begin;
alter table public.profiles add column if not exists suspension_reason text;
alter table public.profiles add column if not exists suspension_started_at timestamptz;
alter table public.profiles add column if not exists suspended_by uuid references auth.users(id) on delete set null;
-- Suspension is an application access gate, not an Auth ban: the user must still be able to sign in and export their own data.
commit;