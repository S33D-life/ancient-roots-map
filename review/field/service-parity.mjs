// Pending CI only. Inject the existing Grove harness context, account helper and
// transaction for the disposable Field database. Do not import a live client.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {submit} from './gateway.mjs';
export async function parity(ctx,account,photo,{save:transaction,digest,withdraw,totals}) {
  assert.equal(process.platform,'linux');
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(ctx.receipt.internalNetwork,true);
  assert.equal(ctx.receipt.loopbackPorts,true);
  assert.match(ctx.network,/^s33d-http-\d+-\d+$/);
  for(const url of [ctx.api,ctx.mail,ctx.env.DB_URL])
    assert(['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname));
  assert.equal(typeof transaction,'function');
  const person=await account(ctx,'field-owner'), other=await account(ctx,'field-other');
  const id=randomUUID(),bucket='field-'+randomUUID();
  assert.ifError((await ctx.admin.storage.createBucket(bucket,{public:false})).error);
  const name=person.id+'/'+id;
  const admin=ctx.admin.storage.from(bucket);
  const hash=data=>createHash('sha256').update(data).digest('hex');
  const request={owner:person.id,id,body:{species:'Oak',name:'Fixture',latitude:1,longitude:2,
    accessibility_tier:'private',metadata:{identification:{rank:'unresolved'}}},photo,photoHash:hash(photo)};
  const send=token=>submit({
    verifySession:async()=> (await ctx.client().auth.getUser(token)).data.user?.id,
    approveEncounter:async(a,n,b)=>a===person.id && n===id && b===request.body,
    vault:{async putAndVerify(a,n,h,bytes){
      assert.equal(a+'/'+n,name);
      const put=await admin.upload(name,bytes,{contentType:'image/png',upsert:false});
      if(put.error && !['400','409'].includes(String(put.error.statusCode)))throw put.error;
      const got=await admin.download(name);
      assert.ifError(got.error);
      return hash(Buffer.from(await got.data.arrayBuffer()))===h;
    }},transaction
  },request);
  await assert.rejects(send(other.token));
  const first=await send(person.token);
  assert.equal(first.created,true);
  const saved=await totals();
  assert.deepEqual({...saved},{trees:1,encounters:1,receipts:1,badges:1,species:1,hearts:0,streak:1});
  const retries=await Promise.all([send(person.token),send(person.token)]);
  assert(retries.every(r=>r.id===first.id && r.created===false));
  assert.deepEqual({...await totals()},{...saved});
  console.log('PASS Field replay: one creation and unchanged trigger totals. Lost first reply leaves separate Dashboard reward unconfirmed.');
  for(const client of [ctx.client(),person.client,other.client]){
    const denied=await client.storage.from(bucket).download(name);
    assert(denied.error && !denied.data,'Unexpected direct object read');
  }
  const read=async token=>{
    const actor=(await ctx.client().auth.getUser(token)).data.user?.id;
    if(!actor || await digest(actor,id)!==request.photoHash) return null;
    const result=await admin.download(actor+'/'+id);
    assert.ifError(result.error);
    const bytes=Buffer.from(await result.data.arrayBuffer());
    assert.equal(hash(bytes),request.photoHash);
    return bytes;
  };
  assert.deepEqual(await read(person.token),photo);
  assert.equal(await read(other.token),null);
  assert.equal(await withdraw(other.id,id),0);
  assert.equal(await withdraw(person.id,id),1);
  assert.equal(await read(person.token),null);
  await assert.rejects(send(person.token),/receipt conflict/);
  assert.equal(ctx.blocked.length,0);
}
