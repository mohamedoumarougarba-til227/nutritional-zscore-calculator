#!/usr/bin/env bash
set -euo pipefail
export PGHOST=127.0.0.1 PGPORT=54322 PGDATABASE=postgres PGUSER=postgres PGPASSWORD=postgres
repo="$GITHUB_WORKSPACE"
cd "$RUNNER_TEMP/zscore-lab"
test -f supabase/config.toml
test ! -f supabase/.temp/project-ref
test "$(psql -XAt -c "select count(*) from pg_namespace where nspname='zscore_private'")" = 0
supabase migration new --help >/dev/null
supabase migration up --help | grep -q -- '--local'
supabase migration list --help | grep -q -- '--local'
mkdir -p supabase/migrations
cp "$repo"/supabase/migrations/*.sql supabase/migrations/
test "$(find supabase/migrations -maxdepth 1 -name '*.sql'|wc -l)" = 25
history_count(){ psql -XAt -v ON_ERROR_STOP=1 -c 'select count(*) from supabase_migrations.schema_migrations'; }
if [ "$QUAL_SCOPE" = upgrade ]; then
  supabase migration up --local
  test "$(history_count)" = 25
  # Synthetic identity and non-clinical organization/service through actual local API.
  node "$repo/.github/qualification/r071-upgrade-fixture.mjs"
  psql -XAt -v ON_ERROR_STOP=1 -c "select md5(string_agg(to_jsonb(t)::text,'' order by id)) from public.collab_organizations t" > "$RUNNER_TEMP/upgrade-org-before"
  psql -XAt -v ON_ERROR_STOP=1 -c "select md5(string_agg(to_jsonb(t)::text,'' order by id)) from public.collab_services t" > "$RUNNER_TEMP/upgrade-service-before"
  psql -XAt -v ON_ERROR_STOP=1 -c "select md5(string_agg(to_jsonb(t)::text,'' order by user_id)) from public.collab_profiles t" > "$RUNNER_TEMP/upgrade-profile-before"
  psql -XAt -v ON_ERROR_STOP=1 -c "select count(*) from auth.users" > "$RUNNER_TEMP/upgrade-users-before"
fi
for name in lot_bound_contribution_transition segmented_restore_publication service_notification_feed service_notification_state management_overview collaboration_operational_maintenance restore_terminal_outcomes; do
  before=$(find supabase/migrations -maxdepth 1 -name '*.sql'|wc -l)
  supabase migration new "$name"
  dest=$(find supabase/migrations -maxdepth 1 -name "*_$name.sql")
  test -n "$dest"
  cp "$repo/supabase/candidates/$name.sql" "$dest"
  cmp "$repo/supabase/candidates/$name.sql" "$dest"
  test "$(find supabase/migrations -maxdepth 1 -name '*.sql'|wc -l)" = "$((before+1))"
  echo "CANDIDATE $(basename "$dest") sha256=$(sha256sum "$dest"|cut -d' ' -f1)"
  sleep 1.1
done
test "$(find supabase/migrations -maxdepth 1 -name '*.sql'|wc -l)" = 32
supabase migration up --local
test "$(history_count)" = 32
supabase migration list --local
supabase migration up --local
test "$(history_count)" = 32
test "$(psql -XAt -c 'select synthetic_enabled from zscore_private.clinical_gate')" = f
test "$(psql -XAt -c "select to_regclass('zscore_private.restore_terminal_outcomes') is not null")" = t
if [ "$QUAL_SCOPE" = upgrade ]; then
  psql -XAt -v ON_ERROR_STOP=1 -c "select md5(string_agg(to_jsonb(t)::text,'' order by id)) from public.collab_organizations t" > "$RUNNER_TEMP/upgrade-org-after"
  psql -XAt -v ON_ERROR_STOP=1 -c "select md5(string_agg(to_jsonb(t)::text,'' order by id)) from public.collab_services t" > "$RUNNER_TEMP/upgrade-service-after"
  psql -XAt -v ON_ERROR_STOP=1 -c "select md5(string_agg(to_jsonb(t)::text,'' order by user_id)) from public.collab_profiles t" > "$RUNNER_TEMP/upgrade-profile-after"
  psql -XAt -v ON_ERROR_STOP=1 -c "select count(*) from auth.users" > "$RUNNER_TEMP/upgrade-users-after"
  for item in org service profile users; do cmp "$RUNNER_TEMP/upgrade-$item-before" "$RUNNER_TEMP/upgrade-$item-after"; done
  echo 'PASS upgrade preserved synthetic identity, profile, organization and service'
fi
psql -X -v ON_ERROR_STOP=1 -c "NOTIFY pgrst, 'reload schema';" >/dev/null
sleep 2
echo "RESULT local CLI migration rehearsal $QUAL_SCOPE 32/32 with no-op replay PASS; timestamps are disposable CI-only"
