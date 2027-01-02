// Called only inside the existing isolated Linux service job, after runGrove.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {withField} from './isolated-db.mjs';
import {parity} from './service-parity.mjs';
export async function runField(ctx,account,photo){
 assert.equal(process.platform,'linux');
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(ctx.receipt.internalNetwork,true);
 assert.equal(ctx.receipt.loopbackPorts,true);
 const bin=execFileSync('pg_config',['--bindir'],{encoding:'utf8'}).trim();
 assert.match(bin,/^\/usr\/lib\/postgresql\/\d+\/bin$/);
 await ctx.check('Field private save, replay, original and withdrawal',async()=>{
   await withField(bin,db=>parity(ctx,account,photo,db));
 });
}
