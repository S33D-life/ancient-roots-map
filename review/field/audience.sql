-- New creation events only. No historical rewrite or change to reward functions.
begin;
create function field_private.creation_audience() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
 if new.checkin_method='creation' and not exists(select from public.trees
   where id=new.tree_id and accessibility_tier='public' and merged_into_tree_id is null)
 then new.privacy:='private'; end if;
 return new;
end $$;
revoke all on function field_private.creation_audience() from public,anon,authenticated,service_role;
create trigger field_creation_audience before insert or update of privacy,tree_id on public.tree_checkins
for each row execute function field_private.creation_audience();
commit;
