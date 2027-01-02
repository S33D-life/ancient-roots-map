-- Required in same transaction as containment activation. No provisioning.
do $$
begin
 if to_regprocedure('field_private.save(uuid,jsonb,text)') is null
    or not exists(select 1 from pg_trigger where tgrelid='public.tree_checkins'::regclass
       and tgname='field_creation_audience' and tgenabled in ('O','A'))
    or not exists(select from pg_roles where rolname='field_gateway' and not rolcanlogin
       and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication)
 then raise exception 'Field components not ready'; end if;
 if exists(select from pg_roles where rolname in ('anon','authenticated','service_role','authenticator')
      and (pg_has_role(oid,'field_gateway','MEMBER') or pg_has_role(oid,'field_intake','MEMBER')
        or has_function_privilege(oid,'field_private.original_digest(uuid)','EXECUTE')
        or has_function_privilege(oid,'field_private.save(uuid,jsonb,text)','EXECUTE')))
   or not has_function_privilege('field_gateway','field_private.save(uuid,jsonb,text)','EXECUTE')
   or has_any_column_privilege('field_gateway','public.trees','INSERT')
   or exists(select from pg_class where oid in ('public.trees'::regclass,'public.research_trees'::regclass,
       'public.tree_checkins'::regclass) and not relrowsecurity)
 then raise exception 'Unexpected writer permissions'; end if;
end $$;
