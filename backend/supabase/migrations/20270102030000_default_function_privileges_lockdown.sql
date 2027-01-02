-- Prevent future functions created by the migration owner from becoming
-- callable through the public Data API unless a migration grants access.
begin;

-- PostgreSQL grants EXECUTE to PUBLIC on new functions unless this global
-- default is revoked. A schema-only revoke does not remove that global grant.
alter default privileges for role postgres
  revoke execute on functions from public;

-- Supabase's project default ACL also grants these roles directly in public.
-- Keep service_role access for trusted backend code; app RPCs must explicitly
-- grant EXECUTE to authenticated after validating their authorization model.
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

commit;
