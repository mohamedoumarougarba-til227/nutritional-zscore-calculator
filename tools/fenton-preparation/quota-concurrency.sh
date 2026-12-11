#!/usr/bin/env bash
set -euo pipefail
# Isolated container, no host port or hosted credentials; cleanup only this container.
name="fenton-quota-fixture-$$"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$name" -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=fixture postgres:16 >/dev/null
for i in $(seq 1 60); do
 if docker exec "$name" pg_isready -U postgres -d fixture >/dev/null 2>&1; then break; fi
 sleep 1
done
pg(){ docker exec -i "$name" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d fixture "$@"; }
pg < tools/fenton-preparation/quota-postgres.sql
pg < tools/fenton-preparation/quota-postgres-test.sql
pg -c "UPDATE fenton_private.control SET enabled=true,concurrency=2,actor_concurrency=1 WHERE singleton"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"; docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
pids=()
for i in $(seq 1 12); do
 ( pg -c "SELECT fenton_private.reserve(lpad(to_hex($i),32,'0'),lpad(to_hex($i),64,'0'),repeat('a',64),1)" > "$tmp/$i" ) &
 pids+=("$!")
done
for p in "${pids[@]}"; do wait "$p"; done
test "$(grep -hxc reserved "$tmp"/* | awk '{s+=$1} END{print s}')" = 2
test "$(pg -c "SELECT count(*) FROM fenton_private.reservation WHERE state='active'")" = 2
# Across independent connections, settled IDs remain spent and uncertain slots retained.
pg -c "SELECT fenton_private.finish(request_id,'uncertain') FROM fenton_private.reservation WHERE state='active'"
test "$(pg -c "SELECT fenton_private.reserve(repeat('f',32),repeat('f',64),repeat('a',64),1)")" = denied
pg -c "UPDATE fenton_private.control SET enabled=false WHERE singleton"
test "$(pg -c "SELECT fenton_private.reserve(repeat('e',32),repeat('e',64),repeat('a',64),1)")" = disabled
echo 'PASS 12 concurrent database connections: exactly 2 admitted; uncertainty and disabled gate preserved'

node tools/fenton-preparation/server-flow-postgres.cjs "$name"

# Real restart inside the same disposable container only.
docker restart "$name" >/dev/null
for i in $(seq 1 60); do
 if docker exec "$name" pg_isready -U postgres -d fixture >/dev/null 2>&1; then break; fi
 sleep 1
done
test "$(pg -c "SELECT enabled FROM fenton_private.control WHERE singleton")" = f
test "$(pg -c "SELECT count(*) FROM fenton_private.ticket_issue")" = 3
test "$(pg -c "SELECT count(*) FROM fenton_private.reservation WHERE state='uncertain'")" = 1
test "$(pg -c "SELECT count(*) FROM fenton_private.reservation WHERE state='settled'")" = 1
echo 'PASS PostgreSQL restart: disabled gate, issued tickets, spent and uncertain reservations persisted'
