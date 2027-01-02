-- REVIEW ONLY. Requires an independently authenticated, tested Field writer first.
begin;
set local lock_timeout='2s';
lock table public.trees,public.research_trees in share row exclusive mode;
do $$
begin
 if not exists(select from pg_roles where rolname='field_intake' and not rolcanlogin
   and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication)
   or exists(select from pg_roles where rolname in ('anon','authenticated','authenticator','service_role')
   and pg_has_role(oid,'field_intake','MEMBER')) or
   not has_column_privilege('field_intake','public.trees','id','INSERT') then
   raise exception 'Field writer prerequisite not satisfied';
 end if;
end $$;
create schema map_pause;
revoke all on schema map_pause from public,anon,authenticated,service_role;
create function map_pause.field_only() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   if current_user <> 'field_intake' or auth.uid() is null or new.created_by is distinct from auth.uid()
      or new.merged_into_tree_id is not null
      or num_nonnulls(new.source_id,new.source_name,new.source_url,new.project_name,new.project_url)>0 then
     raise insufficient_privilege using message='Map creation requires the authorised Field route';
   end if;
 elsif (new.id,new.created_by,new.source_id,new.source_name,new.source_url,new.project_name,new.project_url)
    is distinct from (old.id,old.created_by,old.source_id,old.source_name,old.source_url,old.project_name,old.project_url) then
   raise insufficient_privilege using message='Map provenance frozen';
 end if;
 return new;
end $$;
create function map_pause.research_only() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then
   raise insufficient_privilege using message='Research replacement paused';
 elsif tg_op='UPDATE' then
   if (new.id,new.converted_tree_id,new.linked_tree_id,new.converted_at,new.converted_by,new.conversion_notes,
       new.source_program,new.source_row_ref)
      is distinct from (old.id,old.converted_tree_id,old.linked_tree_id,old.converted_at,old.converted_by,old.conversion_notes,
       old.source_program,old.source_row_ref) then raise insufficient_privilege; end if;
   if new.conversion_status is not distinct from old.conversion_status then return new; end if;
   if old.conversion_status is null or old.conversion_status not in ('candidate','research_only')
      or public.has_role(auth.uid(),'curator') is not true then raise insufficient_privilege; end if;
 elsif num_nonnulls(new.converted_tree_id,new.linked_tree_id,new.converted_at,new.converted_by,new.conversion_notes)>0
    or new.conversion_status is distinct from 'research_only' then raise insufficient_privilege;
 end if;
 if new.conversion_status is null or new.conversion_status not in ('research_only','candidate') then
   raise insufficient_privilege using message='Research conversion paused';
 end if;
 return new;
end $$;
revoke all on function map_pause.field_only(),map_pause.research_only() from public,anon,authenticated,service_role;
-- Reject before creation effects. Also validate final values after any BEFORE triggers.
create function map_pause.one_field_row() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from inserted_field_rows offset 1) then
   raise insufficient_privilege using message='One Field record per statement';
 end if;
 return null;
end $$;
revoke all on function map_pause.one_field_row() from public,anon,authenticated,service_role;
create trigger pause_map_batch after insert on public.trees referencing new table as inserted_field_rows
 for each statement execute function map_pause.one_field_row();
create trigger pause_map_input before insert on public.trees for each row execute function map_pause.field_only();
create trigger pause_map_final after insert or update on public.trees for each row execute function map_pause.field_only();
create trigger pause_conversion after insert or update or delete on public.research_trees for each row execute function map_pause.research_only();
revoke insert on public.trees from public,anon,authenticated,service_role;
revoke truncate,trigger on public.trees,public.research_trees from public,anon,authenticated,service_role;
commit;
