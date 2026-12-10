-- Synthetic qualification; rollback all changes to the disabled gate and ledger.
\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE a text:=repeat('a',64); b text:=repeat('b',64); net text:=repeat('c',64); othernet text:=repeat('d',64);
BEGIN
 IF fenton_private.reserve(repeat('1',32),a,net,1)<>'disabled' THEN RAISE EXCEPTION 'gate'; END IF;
 UPDATE fenton_private.control SET enabled=true,global_requests=3,global_rows=8,actor_requests=2,actor_rows=5,network_requests=2,concurrency=2,actor_concurrency=1 WHERE singleton;
 IF fenton_private.reserve(repeat('1',32),a,net,2)<>'reserved' THEN RAISE EXCEPTION 'reserve'; END IF;
 IF fenton_private.reserve(repeat('1',32),b,net,1)<>'duplicate' THEN RAISE EXCEPTION 'replay'; END IF;
 IF fenton_private.reserve(repeat('2',32),a,net,1)<>'denied' THEN RAISE EXCEPTION 'actor concurrency'; END IF;
 IF fenton_private.reserve(repeat('2',32),b,net,2)<>'reserved' THEN RAISE EXCEPTION 'second'; END IF;
 IF fenton_private.reserve(repeat('3',32),repeat('e',64),othernet,1)<>'denied' THEN RAISE EXCEPTION 'global concurrency'; END IF;
 IF fenton_private.finish(repeat('1',32),'uncertain')<>'finished' THEN RAISE EXCEPTION 'uncertainty'; END IF;
 IF fenton_private.finish(repeat('1',32),'settled')<>'not-active' THEN RAISE EXCEPTION 'uncertain refund'; END IF;
 IF fenton_private.finish(repeat('2',32),'settled')<>'finished' THEN RAISE EXCEPTION 'finish'; END IF;
 IF fenton_private.reserve(repeat('3',32),b,net,1)<>'denied' THEN RAISE EXCEPTION 'network quota'; END IF;
 IF fenton_private.reserve(repeat('3',32),b,othernet,5)<>'denied' THEN RAISE EXCEPTION 'row quota'; END IF;
 IF fenton_private.reserve(repeat('3',32),b,othernet,1)<>'reserved' THEN RAISE EXCEPTION 'new network'; END IF;
 IF fenton_private.finish(repeat('3',32),'settled')<>'finished' THEN RAISE EXCEPTION 'finish 3'; END IF;
 IF fenton_private.reserve(repeat('4',32),b,othernet,1)<>'denied' THEN RAISE EXCEPTION 'global request cap'; END IF;
 -- Simulate historical window for fixture only. Old IDs and active reservations survive.
 UPDATE fenton_private.reservation SET window_id=window_id-1;
 IF fenton_private.reserve(repeat('2',32),b,net,1)<>'duplicate' THEN RAISE EXCEPTION 'cross-window replay'; END IF;
 IF fenton_private.reserve(repeat('4',32),a,othernet,1)<>'denied' THEN RAISE EXCEPTION 'uncertain across windows'; END IF;
 IF fenton_private.reserve(repeat('4',32),b,othernet,1)<>'reserved' THEN RAISE EXCEPTION 'rollover'; END IF;
 UPDATE fenton_private.control SET enabled=false WHERE singleton;
 IF fenton_private.reserve(repeat('5',32),b,net,1)<>'disabled' THEN RAISE EXCEPTION 'kill switch'; END IF;
 IF fenton_private.finish(repeat('4',32),'settled')<>'finished' THEN RAISE EXCEPTION 'finish while disabled'; END IF;
END $$;
CREATE ROLE fenton_fixture_public NOLOGIN;
SET LOCAL ROLE fenton_fixture_public;
DO $$ BEGIN
 IF has_schema_privilege(current_user,'fenton_private','USAGE') THEN RAISE EXCEPTION 'public schema grant'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
DO $$ BEGIN
 IF (SELECT enabled FROM fenton_private.control WHERE singleton) OR EXISTS(SELECT 1 FROM fenton_private.reservation) THEN RAISE EXCEPTION 'fixture residue'; END IF;
END $$;
SELECT 'PASS disabled gate, limits, uncertainty, cross-window idempotency, private schema and rollback' AS result;
