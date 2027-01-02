import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
import {sha,waitFor} from './support.mjs';
import {ok,media,photo,account} from './grove.mjs';
import {browserAcceptance} from './browser.mjs';
export async function runFounding(c){
 const code=transformSync(readFileSync('src/lib/life-groves/foundingAuthReturn.ts','utf8'),{loader:'ts',format:'esm'}).code;
 const {foundingEmailReturn}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const bytes=readFileSync('supabase/migrations/20261121152000_founding_grove_entitlements.sql');await c.db.unsafe(bytes.toString());c.receipt.foundingMigrationSHA256=sha(bytes);await c.db.unsafe("NOTIFY pgrst,'reload schema'");
 // Wait for the disposable PostgREST schema cache before issuing exactly once.
 await waitFor(async()=>{
  const {error}=await c.admin.from('founding_grove_invitations').select('id').limit(0);
  if(error?.code==='PGRST205')return false;
  assert.ifError(error);
  return true;
 },'local founding schema');
 const backer=c.users.other,member=c.users.member;
 const renewed=ok(await c.client().auth.signInWithPassword({email:backer.email,password:backer.password})).session;assert(renewed);c.secrets.add(renewed.access_token);backer.token=renewed.access_token;backer.client=c.client(backer.token);let token,entitlement;const oldGrove=c.fixture.grove;
 await c.check('Local maintainer issuance; anonymous and wrong-account activation denied',async()=>{
  token=ok(await c.admin.rpc('issue_founding_grove_invitation',{p_backer_reference:'fictional-backer',p_email:backer.email,p_expires_at:new Date(Date.now()+30*86400000).toISOString()}));c.secrets.add(token);
// Check the original release default and exercise a genuinely future boundary.
  assert.equal((await c.db`UPDATE founding_grove_invitations SET not_before=now()+interval '1 day' WHERE backer_reference='fictional-backer' AND not_before='2026-12-21T00:00:00Z'::timestamptz RETURNING id`).length,1);
  assert((await c.client().rpc('activate_founding_grove',{p_token:token})).error);
  assert((await member.client.rpc('activate_founding_grove',{p_token:token})).error);
  assert((await backer.client.rpc('activate_founding_grove',{p_token:token})).error,'Future not-before was ignored');
 });
 if(!token)throw new Error('Local fictional invitation issuance failed');
 await c.check('Existing email-return helper preserves activation and signup invitation',async()=>{
  const path='/founding-grove/activate/'+token;const u=new URL(foundingEmailReturn('http://127.0.0.1:4355',path,'fictional-signup'));assert.equal(u.searchParams.get('returnTo'),path);assert.equal(u.searchParams.get('invite'),'fictional-signup');
 });
 // Clock changes only this fictional invitation, not server time or product code.
 await c.db`UPDATE founding_grove_invitations SET not_before=now()-interval '1 day' WHERE backer_reference='fictional-backer'`;
 await c.check('Concurrent real HTTP activation returns one entitlement and fixed dates',async()=>{
  const responses=await Promise.all([backer.client,c.client(backer.token)].map(client=>client.rpc('activate_founding_grove',{p_token:token})));
  const [a,b]=responses.map(ok);assert.equal(a.id,b.id);assert.equal(a.life_grove_id,b.life_grove_id);assert.equal(a.activated_at,b.activated_at);assert.equal(a.ends_at,b.ends_at);entitlement=a;
  assert.equal(Number((await c.db`SELECT count(*) AS n FROM founding_grove_entitlements WHERE invitation_id=${a.invitation_id}`)[0].n),1);
  assert.equal(new Date(a.ends_at).getUTCFullYear(),new Date(a.activated_at).getUTCFullYear()+1);
 });
 if(!entitlement)throw new Error('Local activation prerequisite failed');
 await c.check('Redeemed expiry/revocation replay preserves original entitlement; free Grove preserved',async()=>{
  await c.db`UPDATE founding_grove_invitations SET revoked_at=now(),expires_at=now()-interval '1 day' WHERE id=${entitlement.invitation_id}`;
  const again=ok(await backer.client.rpc('activate_founding_grove',{p_token:token}));assert.deepEqual(again,entitlement);
  assert.equal((await c.db`SELECT id FROM life_groves WHERE id=${oldGrove}`).length,1);
  assert((await member.client.rpc('activate_founding_grove',{p_token:token})).error);
 });

 await c.check('New backer confirms local email retaining exact activation return then activates',async()=>{
  const email=`new-backer-${randomUUID()}@example.invalid`;
  const newToken=ok(await c.admin.rpc('issue_founding_grove_invitation',{p_backer_reference:'fictional-new-backer',p_email:email,p_expires_at:new Date(Date.now()+30*86400000).toISOString()}));c.secrets.add(newToken);
  const redirect=foundingEmailReturn('http://127.0.0.1:4355','/founding-grove/activate/'+newToken,'fictional-account-invite');
  const user=await account(c,'new-backer',{email,redirect});
  await c.db`UPDATE founding_grove_invitations SET not_before=now()-interval '1 day' WHERE backer_reference='fictional-new-backer'`;
  const first=ok(await user.client.rpc('activate_founding_grove',{p_token:newToken}));const again=ok(await user.client.rpc('activate_founding_grove',{p_token:newToken}));assert.deepEqual(first,again);assert.equal(first.user_id,user.id);
 });
 const grove=entitlement.life_grove_id,only=randomUUID(),hidden=randomUUID(),family=randomUUID();
 await c.db`INSERT INTO life_grove_members(life_grove_id,user_id) VALUES(${grove},${member.id})`;
 await c.check('Fictional backer first private photo and memory via real APIs',async()=>{
  const path=`${backer.id}/${grove}/${only}.png`;ok(await backer.client.storage.from('offerings-private').upload(path,photo,{contentType:'image/png'}));
  ok(await backer.client.from('life_grove_offerings').insert({id:only,life_grove_id:grove,contributor_user_id:backer.id,contributor_name:'Fictional backer',offering_type:'photo',body_text:'Fictional first private memory',visibility:'private',media_url:c.api+'/storage/v1/object/public/offerings-private/'+path}));
  assert.equal((await media(c,backer,only)).status,200);
 });
 // Other member's Only me text must never enter the owner's archive.
 await c.db`INSERT INTO life_grove_offerings(id,life_grove_id,contributor_user_id,contributor_name,body_text,visibility) VALUES(${hidden},${grove},${member.id},'Fictional member','Excluded private memory','private'),(${family},${grove},${member.id},'Fictional member','Included family memory','family_only')`;
 let rows;
 await c.check('Export owner permission and per-memory audience enforced over HTTP',async()=>{
  rows=ok(await backer.client.rpc('export_life_grove_memories',{p_grove_id:grove}));assert(rows.some(m=>m.id===only));assert(rows.some(m=>m.id===family));assert(!rows.some(m=>m.id===hidden));
  assert((await member.client.rpc('export_life_grove_memories',{p_grove_id:grove})).error);
  assert((await c.client().rpc('export_life_grove_memories',{p_grove_id:grove})).error);
 });
 if(rows)await browserAcceptance(c,{grove,only,author:backer,member,archiveRows:rows});
}
