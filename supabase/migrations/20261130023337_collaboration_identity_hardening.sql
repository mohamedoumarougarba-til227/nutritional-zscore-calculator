-- Explicit deny is intentional: the audit log is written only by vetted backend functions.
create policy audit_no_client_access on zscore_private.audit_events for all to authenticated using (false) with check (false);
create index collab_service_memberships_org_service_idx on public.collab_service_memberships(organization_id,service_id);
