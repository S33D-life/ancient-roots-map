-- Review only. Dedicated backend caller after validated human session and Field policy.
-- No grants to browser or general service roles. Install before containment.
begin;
create schema field_private;
revoke all on schema field_private from public,anon,authenticated,service_role;
grant usage on schema field_private to field_intake,field_gateway;
-- Keep the key after withdrawal. Do not retain the original location, text or image.
create table field_private.receipts (
  encounter uuid primary key, actor uuid not null, fingerprint bytea not null,
  photo_sha text check(photo_sha ~ '^[0-9a-f]{64}$')
);
revoke all on field_private.receipts from public,anon,authenticated,service_role,field_gateway;
grant insert,select on field_private.receipts to field_intake;
create function field_private.save(p_id uuid, p_body jsonb, p_photo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 t public.trees%rowtype;
 fingerprint bytea := sha256(convert_to(jsonb_build_array(p_body,p_photo)::text,'UTF8'));
 prior field_private.receipts%rowtype;
begin
 if actor is null or p_id is null or jsonb_typeof(p_body) is distinct from 'object'
    or (p_photo is not null and p_photo !~ '^[0-9a-f]{64}$') then raise insufficient_privilege; end if;
 if p_body - array['name','species','metadata','species_key','lineage','latitude','longitude',
    'garden_id','accessibility_tier','access_notes','description','what3words','estimated_age',
    'age_min','age_max','age_exact','age_confidence','age_source','variety_name','is_orchard',
    'propagation_type','parent_description','planted_year','created_at'] <> '{}'::jsonb then
   raise insufficient_privilege;
 end if;
 t := jsonb_populate_record(null::public.trees,p_body);
 if nullif(trim(t.name),'') is null or nullif(trim(t.species),'') is null
    or t.accessibility_tier is null or t.accessibility_tier not in ('public','visible','private','garden')
    or t.latitude is null or t.longitude is null or t.latitude not between -90 and 90
    or t.longitude not between -180 and 180
    or jsonb_typeof(t.metadata) is distinct from 'object'
    or t.metadata - 'identification' <> '{}'::jsonb
    or jsonb_typeof(t.metadata->'identification') is distinct from 'object'
    or (t.metadata->'identification') - array['entered_name','rank','certainty','source'] <> '{}'::jsonb
    then raise exception 'Invalid Field submission'; end if;
 insert into field_private.receipts values(p_id,actor,fingerprint,p_photo) on conflict do nothing;
 if not found then
   select * into strict prior from field_private.receipts where encounter=p_id;
   if prior.actor<>actor or prior.fingerprint<>fingerprint or not exists(
      select from public.trees where id=p_id and created_by=actor and merged_into_tree_id is null)
      then raise exception 'Field receipt conflict'; end if;
   return jsonb_build_object('id',p_id,'created',false);
 end if;
 insert into public.trees(id,created_by,name,species,metadata,species_key,lineage,latitude,longitude,
   garden_id,accessibility_tier,access_notes,description,what3words,estimated_age,age_min,age_max,age_exact,
   age_confidence,age_source,variety_name,is_orchard,propagation_type,parent_description,planted_year,created_at,photo_status)
 values(p_id,actor,t.name,t.species,t.metadata,t.species_key,t.lineage,t.latitude,t.longitude,
   t.garden_id,t.accessibility_tier,t.access_notes,t.description,t.what3words,t.estimated_age,t.age_min,t.age_max,t.age_exact,
   t.age_confidence,t.age_source,t.variety_name,coalesce(t.is_orchard,false),t.propagation_type,t.parent_description,
   t.planted_year,coalesce(t.created_at,now()),case when p_photo is null then 'none' else 'pending' end);
 return jsonb_build_object('id',p_id,'created',true);
end $$;
alter function field_private.save(uuid,jsonb,text) owner to field_intake;
revoke all on function field_private.save(uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function field_private.save(uuid,jsonb,text) to field_gateway;
-- Never sign a public URL. The gateway checks this on every original read.
create function field_private.original_digest(p_id uuid)
returns text language sql stable security definer set search_path='' as $$
 select r.photo_sha from field_private.receipts r
 join public.trees t on t.id=r.encounter and t.created_by=r.actor
 where r.encounter=p_id and r.actor=auth.uid() and t.merged_into_tree_id is null
$$;
alter function field_private.original_digest(uuid) owner to field_intake;
revoke all on function field_private.original_digest(uuid) from public,anon,authenticated,service_role;
grant execute on function field_private.original_digest(uuid) to field_gateway;
commit;
