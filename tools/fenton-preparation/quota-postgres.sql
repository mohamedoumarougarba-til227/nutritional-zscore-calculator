-- Candidate only: execute solely in a disposable PostgreSQL database.
-- No migration under supabase/, no exposed RPC, no hosting mutation.
BEGIN;
CREATE SCHEMA fenton_private;
REVOKE ALL ON SCHEMA fenton_private FROM PUBLIC;
CREATE TABLE fenton_private.control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 window_seconds integer NOT NULL CHECK(window_seconds BETWEEN 1 AND 86400),
 global_requests integer NOT NULL CHECK(global_requests BETWEEN 1 AND 1000000),
 global_rows integer NOT NULL CHECK(global_rows BETWEEN 1 AND 100000000),
 actor_requests integer NOT NULL CHECK(actor_requests BETWEEN 1 AND global_requests),
 actor_rows integer NOT NULL CHECK(actor_rows BETWEEN 1 AND global_rows),
 network_requests integer NOT NULL CHECK(network_requests BETWEEN 1 AND global_requests),
 concurrency integer NOT NULL CHECK(concurrency BETWEEN 1 AND global_requests),
 actor_concurrency integer NOT NULL CHECK(actor_concurrency BETWEEN 1 AND concurrency),
 ledger_limit integer NOT NULL CHECK(ledger_limit BETWEEN 1 AND 10000000),
 last_clock timestamptz NOT NULL DEFAULT '-infinity'
);
-- Test policy only, not real provider quotas. Gate is OFF on creation.
INSERT INTO fenton_private.control(singleton,enabled,window_seconds,global_requests,global_rows,actor_requests,actor_rows,network_requests,concurrency,actor_concurrency,ledger_limit)
VALUES(true,false,3600,100,1000,10,100,30,4,1,100000);
CREATE TABLE fenton_private.reservation (
 request_id text PRIMARY KEY CHECK(request_id ~ '^[0-9a-f]{32}$'),
 actor text NOT NULL CHECK(actor ~ '^[0-9a-f]{64}$'),
 network text NOT NULL CHECK(network ~ '^[0-9a-f]{64}$'),
 window_id bigint NOT NULL,
 row_count integer NOT NULL CHECK(row_count>0),
 state text NOT NULL CHECK(state IN ('active','uncertain','settled')),
 created_at timestamptz NOT NULL,
 finished_at timestamptz,
 CHECK ((state='active')=(finished_at IS NULL))
);
CREATE INDEX ON fenton_private.reservation(window_id,actor);
CREATE INDEX ON fenton_private.reservation(window_id,network);
CREATE INDEX ON fenton_private.reservation(actor) WHERE state IN ('active','uncertain');
-- All admissions and finishes serialize on the single control row.
-- Invoker privileges only; future dedicated backend role needs reviewed grants.
-- Caller cannot choose time, state, or reset counters; no clinical payload stored.
CREATE FUNCTION fenton_private.reserve(p_id text,p_actor text,p_network text,p_rows integer)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,fenton_private AS $$
DECLARE c fenton_private.control%ROWTYPE; n timestamptz; w bigint;
 g bigint; gr bigint; a bigint; ar bigint; net bigint; live bigint; al bigint;
BEGIN
 SELECT * INTO STRICT c FROM fenton_private.control WHERE singleton FOR UPDATE;
 IF NOT c.enabled THEN RETURN 'disabled'; END IF;
 IF p_id IS NULL OR p_id !~ '^[0-9a-f]{32}$' OR p_actor IS NULL OR p_actor !~ '^[0-9a-f]{64}$' OR p_network IS NULL OR p_network !~ '^[0-9a-f]{64}$' OR p_rows IS NULL OR p_rows<1 OR p_rows>c.global_rows THEN RETURN 'invalid'; END IF;
 n:=clock_timestamp(); IF n<c.last_clock THEN RETURN 'clock'; END IF;
 IF EXISTS(SELECT 1 FROM fenton_private.reservation WHERE request_id=p_id) THEN RETURN 'duplicate'; END IF;
 IF (SELECT count(*) FROM fenton_private.reservation)>=c.ledger_limit THEN RETURN 'capacity'; END IF;
 w:=floor(extract(epoch FROM n)/c.window_seconds)::bigint;
 SELECT count(*),coalesce(sum(row_count),0),
 count(*) FILTER(WHERE actor=p_actor),coalesce(sum(row_count) FILTER(WHERE actor=p_actor),0),
 count(*) FILTER(WHERE network=p_network)
 INTO g,gr,a,ar,net FROM fenton_private.reservation WHERE window_id=w;
 SELECT count(*),count(*) FILTER(WHERE actor=p_actor) INTO live,al
 FROM fenton_private.reservation WHERE state IN ('active','uncertain');
 IF g>=c.global_requests OR gr+p_rows>c.global_rows OR a>=c.actor_requests OR ar+p_rows>c.actor_rows OR net>=c.network_requests OR live>=c.concurrency OR al>=c.actor_concurrency THEN RETURN 'denied'; END IF;
 INSERT INTO fenton_private.reservation VALUES(p_id,p_actor,p_network,w,p_rows,'active',n,NULL);
 UPDATE fenton_private.control SET last_clock=n WHERE singleton;
 RETURN 'reserved';
END $$;
CREATE FUNCTION fenton_private.finish(p_id text,p_outcome text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,fenton_private AS $$
DECLARE c fenton_private.control%ROWTYPE; n timestamptz;
BEGIN
 SELECT * INTO STRICT c FROM fenton_private.control WHERE singleton FOR UPDATE;
 IF p_id IS NULL OR p_id !~ '^[0-9a-f]{32}$' OR p_outcome IS NULL OR p_outcome NOT IN ('settled','uncertain') THEN RETURN 'invalid'; END IF;
 n:=clock_timestamp(); IF n<c.last_clock THEN RETURN 'clock'; END IF;
 UPDATE fenton_private.reservation SET state=p_outcome,finished_at=n WHERE request_id=p_id AND state='active';
 IF NOT FOUND THEN RETURN 'not-active'; END IF;
 UPDATE fenton_private.control SET last_clock=n WHERE singleton;
 RETURN 'finished';
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA fenton_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA fenton_private FROM PUBLIC;

-- Synthetic issuance policy, separate from computation quota. Never install this
-- disposable role/schema on a hosted database without a reviewed migration.
ALTER TABLE fenton_private.control
 ADD COLUMN issue_global_requests integer NOT NULL DEFAULT 1000 CHECK(issue_global_requests BETWEEN 1 AND 1000000),
 ADD COLUMN issue_actor_requests integer NOT NULL DEFAULT 100 CHECK(issue_actor_requests BETWEEN 1 AND issue_global_requests),
 ADD COLUMN issue_network_requests integer NOT NULL DEFAULT 300 CHECK(issue_network_requests BETWEEN 1 AND issue_global_requests),
 ADD COLUMN issue_ttl_seconds integer NOT NULL DEFAULT 120 CHECK(issue_ttl_seconds BETWEEN 1 AND 300);
CREATE TABLE fenton_private.ticket_issue (
 request_id text PRIMARY KEY CHECK(request_id ~ '^[0-9a-f]{32}$'),
 actor text NOT NULL CHECK(actor ~ '^[0-9a-f]{64}$'),
 network text NOT NULL CHECK(network ~ '^[0-9a-f]{64}$'),
 ticket_hash text NOT NULL CHECK(ticket_hash ~ '^[0-9a-f]{64}$'),
 window_id bigint NOT NULL,
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE INDEX ON fenton_private.ticket_issue(window_id,actor);
CREATE INDEX ON fenton_private.ticket_issue(window_id,network);
CREATE FUNCTION fenton_private.issue_ticket(p_id text,p_actor text,p_network text,p_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,fenton_private AS $$
DECLARE c fenton_private.control%ROWTYPE; n timestamptz; w bigint; g bigint; a bigint; net bigint;
BEGIN
 SELECT * INTO STRICT c FROM fenton_private.control WHERE singleton FOR UPDATE;
 IF NOT c.enabled THEN RETURN 'disabled'; END IF;
 IF p_id IS NULL OR p_id !~ '^[0-9a-f]{32}$' OR p_actor IS NULL OR p_actor !~ '^[0-9a-f]{64}$' OR p_network IS NULL OR p_network !~ '^[0-9a-f]{64}$' OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RETURN 'invalid'; END IF;
 n:=clock_timestamp(); IF n<c.last_clock THEN RETURN 'clock'; END IF;
 IF EXISTS(SELECT 1 FROM fenton_private.ticket_issue WHERE request_id=p_id) OR EXISTS(SELECT 1 FROM fenton_private.reservation WHERE request_id=p_id) THEN RETURN 'duplicate'; END IF;
 IF (SELECT count(*) FROM fenton_private.ticket_issue)>=c.ledger_limit THEN RETURN 'capacity'; END IF;
 w:=floor(extract(epoch FROM n)/c.window_seconds)::bigint;
 SELECT count(*),count(*) FILTER(WHERE actor=p_actor),count(*) FILTER(WHERE network=p_network)
 INTO g,a,net FROM fenton_private.ticket_issue WHERE window_id=w;
 IF g>=c.issue_global_requests OR a>=c.issue_actor_requests OR net>=c.issue_network_requests THEN RETURN 'denied'; END IF;
 INSERT INTO fenton_private.ticket_issue VALUES(p_id,p_actor,p_network,p_hash,w,n,n+make_interval(secs=>c.issue_ttl_seconds));
 UPDATE fenton_private.control SET last_clock=n WHERE singleton;
 RETURN 'issued';
END $$;
CREATE FUNCTION fenton_private.reserve_issued(p_id text,p_actor text,p_network text,p_rows integer,p_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,fenton_private AS $$
DECLARE c fenton_private.control%ROWTYPE; n timestamptz;
BEGIN
 SELECT * INTO STRICT c FROM fenton_private.control WHERE singleton FOR UPDATE;
 IF NOT c.enabled THEN RETURN 'disabled'; END IF;
 n:=clock_timestamp(); IF n<c.last_clock THEN RETURN 'clock'; END IF;
 IF NOT EXISTS(SELECT 1 FROM fenton_private.ticket_issue WHERE request_id=p_id AND actor=p_actor AND network=p_network AND ticket_hash=p_hash AND expires_at>n) THEN RETURN 'ticket'; END IF;
 -- Same locked control row and transaction; the reservation primary key spends the ID.
 RETURN fenton_private.reserve(p_id,p_actor,p_network,p_rows);
END $$;
CREATE FUNCTION fenton_private.finish_issued(p_id text,p_outcome text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,fenton_private AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM fenton_private.ticket_issue WHERE request_id=p_id) THEN RETURN 'ticket'; END IF;
 RETURN fenton_private.finish(p_id,p_outcome);
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA fenton_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA fenton_private FROM PUBLIC;
CREATE ROLE fenton_fixture_backend NOLOGIN;
GRANT USAGE ON SCHEMA fenton_private TO fenton_fixture_backend;
GRANT EXECUTE ON FUNCTION fenton_private.issue_ticket(text,text,text,text), fenton_private.reserve_issued(text,text,text,integer,text), fenton_private.finish_issued(text,text) TO fenton_fixture_backend;
COMMIT;
