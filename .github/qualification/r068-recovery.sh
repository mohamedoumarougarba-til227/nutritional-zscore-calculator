#!/usr/bin/env bash
set -euo pipefail
export PGHOST=127.0.0.1 PGPORT=54322 PGDATABASE=postgres PGUSER=postgres PGPASSWORD=postgres
test "$(psql -XAt -c 'select synthetic_enabled from zscore_private.clinical_gate')" = f
test "$(psql -XAt -c 'select count(*) from auth.users')" = 3
umask 077
dir="$RUNNER_TEMP/zscore-recovery"
mkdir -p "$dir"
db=$(docker ps --format '{{.Names}}' | grep '^supabase_db_zscore-r060-ci$')
test -n "$db"
source_id=$(docker inspect --format '{{.Id}}' "$db")
cat > "$dir/catalog.sql" <<'SQL'
SELECT n.nspname||'.'||c.relname||'|'||c.relkind::text||'|'||c.relrowsecurity::text||'|'||c.relforcerowsecurity::text||'|'||pg_get_userbyid(c.relowner)||'|'||coalesce((SELECT string_agg(concat_ws(':',pg_get_userbyid(a.grantor),CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,a.privilege_type,a.is_grantable),',' ORDER BY a.grantor,a.grantee,a.privilege_type,a.is_grantable) FROM aclexplode(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a),'') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','zscore_private') AND c.relkind IN ('r','p','v','m','S') ORDER BY 1;
SELECT n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')|'||p.prosecdef::text||'|'||pg_get_userbyid(p.proowner)||'|'||coalesce((SELECT string_agg(concat_ws(':',pg_get_userbyid(a.grantor),CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,a.privilege_type,a.is_grantable),',' ORDER BY a.grantor,a.grantee,a.privilege_type,a.is_grantable) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a),'')||'|'||md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','zscore_private') AND p.prokind='f' ORDER BY 1;
SELECT schemaname||'.'||tablename||'|'||policyname||'|'||roles::text||'|'||cmd||'|'||coalesce(qual,'')||'|'||coalesce(with_check,'') FROM pg_policies WHERE schemaname IN ('public','zscore_private') ORDER BY 1;
SELECT n.nspname||'.'||c.conname||'|'||pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname IN ('public','zscore_private') ORDER BY 1;
SQL
cat > "$dir/data.sql" <<'SQL'
SELECT format('SELECT %L, count(*), coalesce(md5(string_agg(md5(to_jsonb(t)::text),'''' ORDER BY md5(to_jsonb(t)::text))),'''') FROM %I.%I t;',schemaname||'.'||tablename,schemaname,tablename) FROM pg_tables WHERE schemaname IN ('public','zscore_private','auth') ORDER BY schemaname,tablename \gexec
SQL
# Stop only the disposable source Auth/REST containers to freeze background writes.
docker stop supabase_auth_zscore-r060-ci supabase_rest_zscore-r060-ci >/dev/null
psql -XqAt -v ON_ERROR_STOP=1 -f "$dir/catalog.sql" > "$dir/catalog-before"
psql -XqAt -v ON_ERROR_STOP=1 -f "$dir/data.sql" > "$dir/data-before"
docker exec "$db" pg_dump -U postgres -d postgres -Fc > "$dir/source.dump" 2>"$dir/dump-error"
test -s "$dir/source.dump"
echo "DUMP bytes=$(stat -c %s "$dir/source.dump") sha256=$(sha256sum "$dir/source.dump" | cut -d' ' -f1)"
cd "$RUNNER_TEMP/zscore-lab"
supabase stop --no-backup > "$dir/stop.log" 2>&1
supabase start -x realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor > "$dir/restart.log" 2>&1
db=$(docker ps --format '{{.Names}}' | grep '^supabase_db_zscore-r060-ci$')
test "$(docker inspect --format '{{.Id}}' "$db")" != "$source_id"
test "$(psql -XAt -c "select count(*) from pg_namespace where nspname='zscore_private'")" = 0
test "$(psql -XAt -c 'select count(*) from auth.users')" = 0
psql -X -v ON_ERROR_STOP=1 -c 'create database zscore_recovery template template0' >/dev/null
test "$(docker exec -u postgres "$db" psql -U supabase_admin -d postgres -XAt -c "select rolsuper from pg_roles where rolname=current_user")" = t
if ! docker exec -i -u postgres "$db" pg_restore -U supabase_admin -d zscore_recovery --exit-on-error < "$dir/source.dump" > "$dir/restore.log" 2>&1; then
  echo 'FAIL logical database restore into clean destination; inspect limited error class'
  grep -E 'pg_restore: error:' "$dir/restore.log" | sed -E 's/(eyJ|sb_secret_|sb_publishable_)[A-Za-z0-9._-]+/[redacted]/g' | cut -c1-240 | head -3
  exit 1
fi
PGDATABASE=zscore_recovery psql -XqAt -v ON_ERROR_STOP=1 -f "$dir/catalog.sql" > "$dir/catalog-after"
PGDATABASE=zscore_recovery psql -XqAt -v ON_ERROR_STOP=1 -f "$dir/data.sql" > "$dir/data-after"
# PostgreSQL pg_dump/pg_restore re-parses associative AND expressions.
# Only the three observed, exact source/destination forms are whitelisted.
# Any changed operand, other expression, owner, policy or privilege still fails.
python3 - "$dir/catalog-before" "$dir/catalog-after" <<'PY'
import pathlib,sys
a,b=map(pathlib.Path,sys.argv[1:])
pairs={
'zscore_private.personal_transfer_decisions_reason_check':('CHECK ((((char_length(TRIM(BOTH FROM reason)) >= 1) AND (char_length(TRIM(BOTH FROM reason)) <= 500)) AND (octet_length(reason) <= 2000)))','CHECK (((char_length(TRIM(BOTH FROM reason)) >= 1) AND (char_length(TRIM(BOTH FROM reason)) <= 500) AND (octet_length(reason) <= 2000)))'),
'zscore_private.shared_contribution_events_reason_check':('CHECK (((reason IS NULL) OR (((char_length(TRIM(BOTH FROM reason)) >= 1) AND (char_length(TRIM(BOTH FROM reason)) <= 500)) AND (octet_length(reason) <= 2000))))','CHECK (((reason IS NULL) OR ((char_length(TRIM(BOTH FROM reason)) >= 1) AND (char_length(TRIM(BOTH FROM reason)) <= 500) AND (octet_length(reason) <= 2000))))'),
'zscore_private.shared_lots_name_check':('CHECK ((((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 150)) AND (octet_length(name) <= 600)))','CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 150) AND (octet_length(name) <= 600)))')}
def canonical(p):
    out=[]
    for line in p.read_text().splitlines():
        k,sep,v=line.partition('|')
        if k in pairs:
            assert v in pairs[k], 'unexpected check definition: '+k
            line=k+sep+pairs[k][1]
        out.append(line)
    return '\n'.join(out)+'\n'
aa,bb=canonical(a),canonical(b)
a.with_suffix('.normalized').write_text(aa)
b.with_suffix('.normalized').write_text(bb)
print('CHECK canonicalization restricted to three exact associative AND definitions')
PY
if ! cmp "$dir/catalog-before.normalized" "$dir/catalog-after.normalized"; then
  diff -u "$dir/catalog-before.normalized" "$dir/catalog-after.normalized" | head -80 || true
  exit 1
fi
if ! cmp "$dir/data-before" "$dir/data-after"; then
  echo 'FAIL table content comparison; only synthetic counts and digests below'
  diff -u "$dir/data-before" "$dir/data-after" | head -60 || true
  exit 1
fi
test "$(PGDATABASE=zscore_recovery psql -XAt -c 'select synthetic_enabled from zscore_private.clinical_gate')" = f
test "$(PGDATABASE=zscore_recovery psql -XAt -c "select count(*) from zscore_private.restore_terminal_outcomes where outcome='abandoned'")" -gt 0
test "$(PGDATABASE=zscore_recovery psql -XAt -c "select count(*) from zscore_private.restore_terminal_outcomes where outcome='published'")" -gt 0
echo "PASS recovered catalog lines=$(wc -l < "$dir/catalog-after") data-table digests=$(wc -l < "$dir/data-after") synthetic gate closed and terminal receipts preserved"
echo 'RESULT Q6 logical recovery into new local volume/database PASS; not hosted disaster recovery or Auth gateway reconnection'
