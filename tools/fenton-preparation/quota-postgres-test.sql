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
DO $$
DECLARE a text:=repeat('a',64); b text:=repeat('b',64); net text:=repeat('c',64); othernet text:=repeat('d',64); h text:=repeat('9',64);
BEGIN
 TRUNCATE fenton_private.reservation, fenton_private.ticket_issue;
 IF fenton_private.issue_ticket(repeat('7',32),a,net,h)<>'disabled' THEN RAISE EXCEPTION 'disabled issuance'; END IF;
 UPDATE fenton_private.control SET enabled=true,issue_global_requests=3,issue_actor_requests=2,issue_network_requests=2 WHERE singleton;
 IF fenton_private.reserve_issued(repeat('7',32),a,net,1,h)<>'ticket' THEN RAISE EXCEPTION 'unissued'; END IF;
 IF fenton_private.issue_ticket(repeat('7',32),a,net,h)<>'issued' THEN RAISE EXCEPTION 'issue'; END IF;
 IF fenton_private.issue_ticket(repeat('7',32),a,net,h)<>'duplicate' THEN RAISE EXCEPTION 'issue replay'; END IF;
 IF fenton_private.reserve_issued(repeat('7',32),a,net,1,repeat('8',64))<>'ticket' THEN RAISE EXCEPTION 'hash'; END IF;
 IF fenton_private.reserve_issued(repeat('7',32),b,net,1,h)<>'ticket' THEN RAISE EXCEPTION 'actor'; END IF;
 IF fenton_private.reserve_issued(repeat('7',32),a,net,1,h)<>'reserved' THEN RAISE EXCEPTION 'issued reserve'; END IF;
 IF fenton_private.reserve_issued(repeat('7',32),a,net,1,h)<>'duplicate' THEN RAISE EXCEPTION 'replay'; END IF;
 IF fenton_private.finish_issued(repeat('7',32),'settled')<>'finished' THEN RAISE EXCEPTION 'finish'; END IF;
 IF fenton_private.issue_ticket(repeat('8',32),a,net,h)<>'issued' THEN RAISE EXCEPTION 'issue2'; END IF;
 IF fenton_private.issue_ticket(repeat('9',32),b,net,h)<>'denied' THEN RAISE EXCEPTION 'network issue cap'; END IF;
 IF fenton_private.issue_ticket(repeat('9',32),a,othernet,h)<>'denied' THEN RAISE EXCEPTION 'actor issue cap'; END IF;
 IF fenton_private.issue_ticket(repeat('9',32),b,othernet,h)<>'issued' THEN RAISE EXCEPTION 'issue3'; END IF;
 IF fenton_private.issue_ticket(repeat('0',32),b,othernet,h)<>'denied' THEN RAISE EXCEPTION 'global issue cap'; END IF;
 UPDATE fenton_private.ticket_issue SET expires_at=clock_timestamp()-interval '1 second' WHERE request_id=repeat('8',32);
 IF fenton_private.reserve_issued(repeat('8',32),a,net,1,h)<>'ticket' THEN RAISE EXCEPTION 'expiry'; END IF;
END $$;
SET LOCAL ROLE fenton_fixture_backend;
DO $$ BEGIN
 IF has_table_privilege(current_user,'fenton_private.control','SELECT,UPDATE') OR has_table_privilege(current_user,'fenton_private.reservation','INSERT,UPDATE,DELETE') OR has_table_privilege(current_user,'fenton_private.ticket_issue','INSERT,UPDATE,DELETE') OR has_function_privilege(current_user,'fenton_private.reserve(text,text,text,integer)','EXECUTE') OR has_function_privilege(current_user,'fenton_private.finish(text,text)','EXECUTE') THEN RAISE EXCEPTION 'overprivileged backend'; END IF;
 IF NOT has_function_privilege(current_user,'fenton_private.reserve_issued(text,text,text,integer,text)','EXECUTE') THEN RAISE EXCEPTION 'missing backend grant'; END IF;
 IF fenton_private.reserve_issued(repeat('9',32),repeat('b',64),repeat('d',64),1,repeat('9',64))<>'reserved' THEN RAISE EXCEPTION 'backend reserve'; END IF;
 IF fenton_private.finish_issued(repeat('9',32),'settled')<>'finished' THEN RAISE EXCEPTION 'backend finish'; END IF;
END $$;
RESET ROLE;
UPDATE fenton_private.control SET enabled=false WHERE singleton;
CREATE ROLE fenton_fixture_public NOLOGIN;
SET LOCAL ROLE fenton_fixture_public;
DO $$ BEGIN
 IF has_schema_privilege(current_user,'fenton_private','USAGE') THEN RAISE EXCEPTION 'public schema grant'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
DO $$ BEGIN
 IF (SELECT enabled FROM fenton_private.control WHERE singleton) OR EXISTS(SELECT 1 FROM fenton_private.reservation) OR EXISTS(SELECT 1 FROM fenton_private.ticket_issue) THEN RAISE EXCEPTION 'fixture residue'; END IF;
END $$;
SELECT 'PASS disabled gate, limits, uncertainty, cross-window idempotency, private schema, durable ticket binding, least privilege and rollback' AS result;
