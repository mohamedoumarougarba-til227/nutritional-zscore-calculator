-- Isolated development DB only. All synthetic probes roll back.
begin;
create table public.zscore_acl_probe(id integer generated always as identity primary key);
create function public.zscore_acl_probe_fn() returns integer language sql as $$select 1$$;
create table zscore_private.zscore_acl_probe(id integer generated always as identity primary key);
create function zscore_private.zscore_acl_probe_fn() returns integer language sql as $$select 1$$;
do $$
declare r text; s text; t record;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  foreach s in array array['public','zscore_private'] loop
   if has_table_privilege(r,s||'.zscore_acl_probe','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'default table grant: % %',r,s; end if;
   if has_sequence_privilege(r,s||'.zscore_acl_probe_id_seq','USAGE,SELECT,UPDATE') then raise exception 'default sequence grant: % %',r,s; end if;
   if has_function_privilege(r,s||'.zscore_acl_probe_fn()','EXECUTE') then raise exception 'default function grant: % %',r,s; end if;
  end loop;
 end loop;
 for t in select n.nspname,c.relname,c.oid,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','zscore_private') and c.relname<>'zscore_acl_probe' loop
  if not t.relrowsecurity then raise exception 'RLS disabled: %.%',t.nspname,t.relname; end if;
  if has_table_privilege('anon',t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') then raise exception 'anonymous grant: %.%',t.nspname,t.relname; end if;
  if has_table_privilege('authenticated',t.oid,'INSERT,UPDATE,DELETE,TRUNCATE') then raise exception 'direct client write: %.%',t.nspname,t.relname; end if;
  if t.nspname='zscore_private' and has_table_privilege('authenticated',t.oid,'SELECT') then raise exception 'private read grant: %',t.relname; end if;
 end loop;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'collab_%' and p.prosecdef) then raise exception 'public privileged RPC'; end if;
 if exists(select 1 from storage.buckets where public) then raise exception 'public storage bucket';end if;
end $$;
select 'PASS: default-deny tables/functions/sequences, RLS, no anonymous grants, no direct client DML, private audit, public RPC invoker, no public buckets' as outcome;
rollback;
