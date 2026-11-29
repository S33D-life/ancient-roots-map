import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID,randomBytes} from 'node:crypto';
import {browserAcceptance} from './browser.mjs';
import {sha,waitFor,localURL} from './local-stack.mjs';
export const photo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=','base64');
export function ok(result){assert.ifError(result.error);return result.data;}
export async function mailLink(c,email,kind='signup'){
 const local=email.split('@')[0];
 return waitFor(async()=>{
  for(const list of ['/api/v1/mailbox/'+local,'/api/v1/messages']){
   const r=await c.safeFetch(c.mail+list);if(!r.ok)continue;const data=await r.json();
   const messages=Array.isArray(data)?data:(data.messages||[]);
   for(const m of [...messages].reverse()){
    if(m.To&&!m.To.some(t=>(t.Address||t.address)===email))continue;
    const id=m.id||m.ID;const path=list.includes('mailbox')?list+'/'+id:'/api/v1/message/'+id;
    const full=await(await c.safeFetch(c.mail+path)).json();
    const body=full.body?.html||full.HTML||full.Text||full.body?.text||'';
    const href=body.match(/href=["']([^"']+)/)?.[1]?.replaceAll('&amp;','&');
    if(href && new URL(href).searchParams.get('type')===kind){localURL(href);c.secrets.add(href);return href;}
   }
  }return false;
 },'local confirmation/recovery email',100);
}
export async function account(c,label,options={}){
 const email=options.email||`${label}-${randomUUID()}@example.invalid`,password='Fixture!'+randomBytes(20).toString('hex');c.secrets.add(password);
 const redirect=options.redirect||'http://127.0.0.1:4355/return?invitation=fictional';
 const auth=c.client();const signed=ok(await auth.auth.signUp({email,password,options:{emailRedirectTo:redirect}}));
 assert(signed.user);assert.equal(signed.session,null,'Unconfirmed signup acquired session');
 assert((await auth.auth.signInWithPassword({email,password})).error,'Unconfirmed login was accepted');
 const link=await mailLink(c,email);const response=await c.safeFetch(link,{redirect:'manual'});assert([302,303].includes(response.status));
 const destination=new URL(response.headers.get('location'));assert.equal(destination.origin,'http://127.0.0.1:4355');assert.equal(destination.pathname,new URL(redirect).pathname);assert.equal(destination.search,new URL(redirect).search);
 const session=ok(await auth.auth.signInWithPassword({email,password})).session;assert(session);c.secrets.add(session.access_token);c.secrets.add(session.refresh_token);
 const user={id:signed.user.id,email,password,token:session.access_token,session,auth,client:c.client(session.access_token)};
 await c.db`INSERT INTO profiles(id,full_name) VALUES(${user.id},${'Fictional '+label})`;
 return user;
}
export async function media(c,user,id){return c.safeFetch(c.api+'/functions/v1/offering-media',{method:'POST',headers:{apikey:c.env.ANON_KEY,Authorization:'Bearer '+(user?.token||c.env.ANON_KEY),'Content-Type':'application/json'},body:JSON.stringify({offering_id:id})});}
export async function runGrove(c){
 await c.db.unsafe(`CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users,full_name text,avatar_url text); CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;`);
 const files=readdirSync('supabase/migrations');
 for(const prefix of ['20260511181830','20260915082615'])await c.db.unsafe(readFileSync('supabase/migrations/'+files.find(f=>f.startsWith(prefix)),'utf8'));
 await c.db.unsafe('GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role; GRANT SELECT,INSERT,UPDATE,DELETE ON public.life_groves,public.life_grove_offerings TO authenticated; GRANT SELECT ON public.life_groves,public.life_grove_offerings TO anon;');
 const migration=readFileSync('supabase/migrations/20261121150000_grove_audience_and_invites.sql');await c.db.unsafe(migration.toString());c.receipt.groveMigrationSHA256=sha(migration);
 await c.db.unsafe("NOTIFY pgrst,'reload schema'");
 c.users={};
 await c.check('Real Auth confirmation and unconfirmed denial',async()=>{for(const label of ['owner','author','member','steward','removed','other'])c.users[label]=await account(c,label);});
 if(Object.keys(c.users).length!==6)throw new Error('Real Auth prerequisites failed; dependent tests not represented as passed');
 const {owner,author,member,steward,removed,other}=c.users;c.photo=photo;
 await c.check('Real email recovery invalidates old password',async()=>{
  ok(await other.auth.auth.resetPasswordForEmail(other.email,{redirectTo:'http://127.0.0.1:4355/recovery'}));
  const link=await mailLink(c,other.email,'recovery');const r=await c.safeFetch(link,{redirect:'manual'});const u=new URL(r.headers.get('location'));assert.equal(u.origin,'http://127.0.0.1:4355');
  const params=new URLSearchParams(u.hash.slice(1));const access_token=params.get('access_token'),refresh_token=params.get('refresh_token');assert(access_token&&refresh_token);c.secrets.add(access_token);c.secrets.add(refresh_token);
  const recovery=c.client();ok(await recovery.auth.setSession({access_token,refresh_token}));const password='Recovered!'+randomBytes(20).toString('hex');c.secrets.add(password);ok(await recovery.auth.updateUser({password}));
  assert((await c.client().auth.signInWithPassword({email:other.email,password:other.password})).error);ok(await c.client().auth.signInWithPassword({email:other.email,password}));other.password=password;
 });
 const grove=randomUUID(),only=randomUUID(),family=randomUUID(),unknown=randomUUID();c.fixture={grove,only,family,unknown};
 await c.db`INSERT INTO life_groves(id,created_by,grove_title) VALUES(${grove},${owner.id},'Fictional local Grove')`;
 for(const u of [author,member,removed])await c.db`INSERT INTO life_grove_members(life_grove_id,user_id,revoked_at) VALUES(${grove},${u.id},${u===removed?new Date():null})`;
 await c.db`INSERT INTO life_grove_stewards(life_grove_id,user_id) VALUES(${grove},${steward.id})`;
 // Real Storage upload, not an insertion into fake storage.objects.
 for(const [id,visibility]of [[only,'private'],[family,'family_only']]){
  const path=`${author.id}/${grove}/${id}.png`;
  await c.check('Author uploads synthetic '+visibility+' photo',async()=>{ok(await author.client.storage.from('offerings-private').upload(path,photo,{contentType:'image/png'}));});
  await c.db`INSERT INTO life_grove_offerings(id,life_grove_id,contributor_user_id,contributor_name,offering_type,body_text,visibility,media_url) VALUES(${id},${grove},${author.id},'Fictional author','photo',${visibility+' fictional memory'},${visibility},${c.api+'/storage/v1/object/public/offerings-private/'+path})`;
 }
 await c.db.unsafe('ALTER TABLE life_grove_offerings DISABLE TRIGGER grove_memory_guard');
 await c.db`INSERT INTO life_grove_offerings(id,life_grove_id,contributor_user_id,contributor_name,body_text,visibility) VALUES(${unknown},${grove},${author.id},'Fictional author','Legacy ambiguous','ambiguous_legacy')`;
 await c.db.unsafe('ALTER TABLE life_grove_offerings ENABLE TRIGGER grove_memory_guard');
 for(const [user,wantOnly,wantFamily]of [[author,true,true],[member,false,true],[owner,false,true],[steward,false,true],[removed,false,false],[other,false,false],[null,false,false]]){
  const label=Object.entries(c.users).find(([,u])=>u===user)?.[0]||'signed-out';
  await c.check('Text audience '+label,async()=>{const rows=ok(await(user?.client||c.client()).from('life_grove_offerings').select('id,body_text').eq('life_grove_id',grove));for(const [id,allowed]of [[only,wantOnly],[family,wantFamily],[unknown,wantOnly]])assert.equal(rows.some(x=>x.id===id),allowed);});
  for(const [id,allowed]of [[only,wantOnly],[family,wantFamily]])await c.check('Exact memory photo audience '+label+' '+(id===only?'private':'family'),async()=>{const r=await media(c,user,id);assert.equal(r.status,allowed?200:403);if(allowed){assert.equal(sha(Buffer.from(await r.arrayBuffer())),sha(photo));assert.match(r.headers.get('cache-control'),/no-store/);}});
 }
 await c.check('Direct public and authenticated Storage reads and signing denied',async()=>{
  const path=`${author.id}/${grove}/${only}.png`;
  assert(!(await c.safeFetch(c.api+'/storage/v1/object/public/offerings-private/'+path)).ok);
  assert((await author.client.storage.from('offerings-private').download(path)).error);
  assert((await author.client.storage.from('offerings-private').createSignedUrl(path,60)).error);
  assert((await member.client.storage.from('offerings-private').download(path)).error);
 });
 await c.check('Signed-out invitation reveals no Grove details',async()=>{assert((await c.client().rpc('get_life_grove_by_invite_token',{p_token:'fictional'})).error);});
 await c.check('Invitation rotation expiry revocation and explicit reinvitation',async()=>{
  const rpc=(u,name,args)=>u.client.rpc(name,args);
  const token=ok(await rpc(owner,'manage_grove_invitation',{p_grove_id:grove,p_rotate:true}));c.secrets.add(token);
  assert((await rpc(removed,'join_life_grove_with_token',{p_token:token})).error);
  assert.equal(ok(await rpc(member,'join_life_grove_with_token',{p_token:token})),grove);
  await c.db`UPDATE life_grove_invite_secrets SET expires_at=now()-interval '1 second' WHERE life_grove_id=${grove}`;
  assert((await rpc(member,'join_life_grove_with_token',{p_token:token})).error);
  const newer=ok(await rpc(owner,'manage_grove_invitation',{p_grove_id:grove,p_rotate:true}));c.secrets.add(newer);assert.notEqual(token,newer);
  assert((await rpc(member,'join_life_grove_with_token',{p_token:token})).error);
  ok(await rpc(owner,'manage_grove_invitation',{p_grove_id:grove,p_rotate:false}));assert((await rpc(member,'join_life_grove_with_token',{p_token:newer})).error);
  assert(ok(await member.client.rpc('list_my_life_groves')).some(g=>g.id===grove));
  ok(await rpc(owner,'set_grove_member_access',{p_grove_id:grove,p_user_id:removed.id,p_reinvite:true}));assert(ok(await removed.client.rpc('list_my_life_groves')).some(g=>g.id===grove));
 });
 await c.check('Revocation denies previously issued JWT text photo and upload',async()=>{
  ok(await owner.client.rpc('set_grove_member_access',{p_grove_id:grove,p_user_id:author.id,p_reinvite:false}));
  assert.equal(ok(await author.client.from('life_grove_offerings').select('id').eq('life_grove_id',grove)).length,0);assert.equal((await media(c,author,only)).status,403);
  assert((await author.client.storage.from('offerings-private').upload(`${author.id}/${grove}/removed.png`,photo,{contentType:'image/png'})).error);
  ok(await owner.client.rpc('set_grove_member_access',{p_grove_id:grove,p_user_id:author.id,p_reinvite:true}));
 });
 await c.check('Real account switching and logout change effective identity',async()=>{
  const browserClient=c.client();ok(await browserClient.auth.signInWithPassword({email:author.email,password:author.password}));assert(ok(await browserClient.from('life_grove_offerings').select('id').eq('id',only)).length===1);
  ok(await browserClient.auth.signOut());ok(await browserClient.auth.signInWithPassword({email:member.email,password:member.password}));assert.equal(ok(await browserClient.from('life_grove_offerings').select('id').eq('id',only)).length,0);ok(await browserClient.auth.signOut());assert.equal(ok(await browserClient.from('life_grove_offerings').select('id').eq('life_grove_id',grove)).length,0);
 });
 await browserAcceptance(c,{grove,only,author,member});
}
