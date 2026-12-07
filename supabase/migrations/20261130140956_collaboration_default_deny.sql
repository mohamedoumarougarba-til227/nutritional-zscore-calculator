-- Deny by default for all future application objects created by postgres.
-- Per-schema grants can add privileges; the global PUBLIC function grant must be revoked globally.
alter default privileges for role postgres revoke execute on functions from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema zscore_private revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema zscore_private revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema zscore_private revoke execute on functions from public, anon, authenticated, service_role;
-- Future object exposure requires an explicit, reviewed grant and RLS policy.
