create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql as
$$select nullif(current_setting('test.actor',true),'')::uuid$$;
grant usage on schema auth to public;
create function public.has_role(uuid,text) returns boolean language sql as
$$select $1='00000000-0000-0000-0000-000000000001' and $2='curator'$$;
create table trees(id uuid primary key,created_by uuid,accessibility_tier text default 'public',
merged_into_tree_id uuid,source_name text,source_url text,project_name text,source_id uuid);
create table tree_checkins(id uuid primary key,tree_id uuid,user_id uuid,canopy_proof boolean default false);
create table research_trees(id uuid primary key,conversion_status text default 'research_only',converted_tree_id uuid,
linked_tree_id uuid, converted_at timestamptz,converted_by uuid,status text default 'research',
source_program text,source_row_ref text,updated_at timestamptz default now());
create table effects(kind text);
create function observe_effect() returns trigger language plpgsql security definer as $$
begin insert into public.effects values(tg_table_name); return new; end $$;
create trigger observe_t after insert or update on trees for each row execute function observe_effect();
create trigger observe_c after insert or update on tree_checkins for each row execute function observe_effect();
grant select,insert,update on trees,research_trees,tree_checkins to authenticated,service_role;
alter table research_trees enable row level security;
create policy curator on research_trees to authenticated
using (has_role(auth.uid(),'curator')) with check (has_role(auth.uid(),'curator'));
insert into research_trees(id,conversion_status) select gen_random_uuid(),'converted' from generate_series(1,68);
update research_trees set converted_tree_id=gen_random_uuid() where id in (select id from research_trees limit 2);
create temp table history as select * from research_trees;
alter table tree_checkins add column checkin_method text default 'manual',
 add column confidence_score integer default 0, add column proof_types text[] default '{}',
 add column minted_status text default 'unminted', add column latitude numeric,
 add column longitude numeric, add column accuracy_m numeric, add column checked_in_at timestamptz default now(),
 add column reflection text;
alter table trees add column species text default 'Synthetic Oak',add column latitude numeric, add column longitude numeric;
alter table tree_checkins alter column id set default gen_random_uuid(),add column privacy text, add column season_stage text;
create table heart_transactions(user_id uuid,tree_id uuid,heart_type text,amount int);
create table species_heart_transactions(user_id uuid,species_family text,amount int,action_type text,tree_id uuid);
create table species_badges(user_id uuid,species_key text,species_name text,badge_name text,trees_mapped int,earned_at timestamptz,unique(user_id,species_key));
create table wanderer_streaks(user_id uuid,current_streak int,longest_streak int,last_mapped_date date,streak_tier text,updated_at timestamptz);
alter table research_trees add column record_status text default 'research', add column conversion_notes text;
alter table trees add column project_url text,add column name text, add column metadata jsonb,add column species_key text,add column lineage text,add column photo_status text default 'none',add column garden_id uuid,add column age_min int, add column is_orchard boolean default false;
grant all on trees,research_trees to anon,authenticated,service_role;
alter table trees enable row level security;
create policy creator on trees for insert with check (created_by=auth.uid());
create policy mine on trees for select using (created_by=auth.uid());
create policy edits on trees for update using (created_by=auth.uid());
create role field_intake nologin noinherit nobypassrls;
grant usage on schema auth,public to field_intake;
grant insert(id,created_by,name,species,metadata,species_key,lineage,latitude,longitude,photo_status,accessibility_tier,garden_id,age_min,is_orchard),select on trees to field_intake;
-- Stand-in for a pre-existing owner function. No such fixture grant in the correction.
create function public.legacy_insert() returns void language sql security definer set search_path='' as $$
insert into public.trees(id,created_by) values(gen_random_uuid(),auth.uid());
$$;
alter table trees add column description text, add column what3words text, add column estimated_age int,
 add column age_exact int,add column age_max int,add column age_source text,add column age_confidence text,
 add column variety_name text,add column propagation_type text,add column parent_description text,
 add column planted_year int,add column access_notes text, add column created_at timestamptz default now();
grant insert(description,what3words,estimated_age,age_exact,age_max,age_source,age_confidence,variety_name,
 propagation_type,parent_description,planted_year,access_notes,created_at) on trees to field_intake;
create policy remove_owned on trees for delete using (created_by=auth.uid());
create policy read_public on trees for select using (accessibility_tier='public');
create role field_gateway nologin;
grant usage on schema auth to field_gateway;
alter table tree_checkins enable row level security;
create policy own_event on tree_checkins to authenticated using(user_id=auth.uid());
create view public.tree_checkins_public with(security_invoker=true) as select id,tree_id from tree_checkins where privacy='public';
grant select on tree_checkins_public,tree_checkins to anon,authenticated;
