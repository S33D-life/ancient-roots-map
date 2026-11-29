/** CI-only real local services. Never links a project or accepts production credentials. */
import assert from 'node:assert/strict';
import {env as runnerEnv} from 'node:process';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import postgres from 'postgres';
import {connect,createServer} from 'node:net';
import {build} from 'esbuild';
import {createClient} from '@supabase/supabase-js';

const repo=process.cwd();
const reportDir=resolve('output/grove-http');
const statePath=join(runnerEnv.RUNNER_TEMP||'/nonexistent','s33d-http-state.json');
const secrets=new Set();
const localProxies=[];
const relaySockets=new Set();
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function redact(value){let s=String(value);for(const secret of secrets)if(secret)s=s.split(secret).join('[redacted]');return s.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g,'[jwt]').replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[local-db]').replace(/[a-f0-9]{40,128}/gi,'[token-or-hash]').slice(-5000);}
function command(bin,args,{cwd=repo,quiet=false}={}){const r=spawnSync(bin,args,{cwd,encoding:'utf8',env:{...runnerEnv,DO_NOT_TRACK:'1',SUPABASE_INTERNAL_IMAGE_REGISTRY:'docker.io'},maxBuffer:12*1024*1024});if(r.status!==0)throw new Error(`Local command ${args[0]} failed: ${redact(r.stderr||r.stdout)}`);if(!quiet&&r.stderr)process.stdout.write(redact(r.stderr));return r.stdout;}
const docker=(args)=>command('docker',args,{quiet:true});
export function localURL(value){const u=new URL(value);assert(['127.0.0.1','localhost','[::1]'].includes(u.hostname),'Non-loopback URL rejected');assert(['http:','postgres:','postgresql:'].includes(u.protocol),'Unexpected URL scheme');return u;}
export async function waitFor(fn,label,attempts=50){for(let i=0;i<attempts;i++){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,200));}throw new Error(`Timed out: ${label}`);}

export async function cleanup(){
 for(const socket of relaySockets)socket.destroy();relaySockets.clear();
 for(const server of localProxies)await new Promise(resolve=>server.close(resolve));localProxies.length=0;
 if(!existsSync(statePath))return {started:false,closed:true};
 const state=JSON.parse(readFileSync(statePath,'utf8'));
 assert(/^s33d-http-\d+-\d+$/.test(state.project),'Unexpected cleanup project');
 assert(state.work.startsWith(runnerEnv.RUNNER_TEMP+'/'),'Unexpected cleanup directory');
 if(state.startupPID){try{process.kill(state.startupPID,'SIGTERM');}catch{}}
 if(state.edgePID){try{process.kill(state.edgePID,'SIGTERM');}catch{/* already closed */}}
 // Only this unique job-owned network and its containers may be removed.
 const inspect=spawnSync('docker',['network','inspect',state.network],{encoding:'utf8'});
 if(inspect.status===0){const net=JSON.parse(inspect.stdout)[0];for(const id of Object.keys(net.Containers||{}))docker(['rm','-f',id]);}
 spawnSync(state.cli,['stop','--project-id',state.project,'--no-backup'],{cwd:state.work,encoding:'utf8',env:{...runnerEnv,DO_NOT_TRACK:'1',SUPABASE_INTERNAL_IMAGE_REGISTRY:'docker.io'}});
 const volumes=docker(['volume','ls','--format','{{.Name}}']).trim().split('\n').filter(x=>x.endsWith('_'+state.project));
 for(const v of volumes)docker(['volume','rm',v]);
 if(inspect.status===0)docker(['network','rm',state.network]);
 assert.equal(spawnSync('docker',['network','inspect',state.network],{stdio:'ignore'}).status!==0,true,'Owned network remains');
 assert.equal(docker(['ps','-aq','--filter',`name=_${state.project}$`]).trim(),'','Owned containers remain');
 assert.equal(docker(['volume','ls','--format','{{.Name}}']).trim().split('\n').filter(x=>x.endsWith('_'+state.project)).length,0,'Owned volumes remain');
 for(const port of [54321,54322,54324,4355]){const listening=await new Promise(resolve=>{const s=connect({host:'127.0.0.1',port});s.once('connect',()=>{s.destroy();resolve(true);});s.once('error',()=>resolve(false));s.setTimeout(1000,()=>{s.destroy();resolve(false);});});assert(!listening,`Owned listener ${port} remains`);}
 const result={started:true,closed:true,listenersClosed:true,ownedContainersRemoved:true,ownedVolumesRemoved:true,networkRemoved:true};
 mkdirSync(reportDir,{recursive:true});writeFileSync(join(reportDir,'cleanup.json'),JSON.stringify(result,null,2)+'\n');return result;
}

async function start(){
 assert.equal(process.platform,'linux','Services run on disposable Linux CI only');
 assert.equal(runnerEnv.GITHUB_ACTIONS,'true','Requires disposable CI runner');
 for(const key of ['SUPABASE_ACCESS_TOKEN','SUPABASE_PROJECT_ID','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','DATABASE_URL'])assert(!runnerEnv[key],`Inherited ${key} forbidden`);
 const project=`s33d-http-${runnerEnv.GITHUB_RUN_ID}-${runnerEnv.GITHUB_RUN_ATTEMPT}`;
 const work=join(runnerEnv.RUNNER_TEMP,project);const network=project;const cli=runnerEnv.S33D_TEST_CLI;
 assert(cli?.startsWith(runnerEnv.RUNNER_TEMP+'/'),'Only job-local pinned CLI permitted');
 mkdirSync(join(work,'supabase/functions'),{recursive:true});mkdirSync(reportDir,{recursive:true});
 writeFileSync(statePath,JSON.stringify({project,network,work,cli}));
 docker(['network','create','--internal','-o','com.docker.network.bridge.host_binding_ipv4=127.0.0.1',network]);
 const config=`project_id = "${project}"
[api]
port = 54321
schemas = ["public"]
[db]
port = 54322
shadow_port = 54320
major_version = 17
[db.seed]
enabled = false
[studio]
enabled = false
[realtime]
enabled = false
[inbucket]
enabled = true
port = 54324
[storage]
enabled = true
[auth]
site_url = "http://127.0.0.1:4355"
additional_redirect_urls = ["http://127.0.0.1:4355/**"]
enable_signup = true
[auth.email]
enable_confirmations = true
max_frequency = "0s"
[auth.email.template.confirmation]
content_path = "./supabase/confirmation.html"
[auth.email.template.recovery]
content_path = "./supabase/recovery.html"
[auth.rate_limit]
email_sent = 200
sign_in_sign_ups = 200
token_verifications = 200
[analytics]
enabled = false
[edge_runtime]
enabled = true
policy = "per_worker"
[functions.offering-media]
verify_jwt = true
import_map = "./functions/offering-media/deno.json"
`;
 writeFileSync(join(work,'supabase/config.toml'),config);
 for(const kind of ['confirmation','recovery'])writeFileSync(join(work,`supabase/${kind}.html`),'<a href="{{ .ConfirmationURL }}">Continue</a><p>S33D-TOKEN {{ .TokenHash }}</p><p>S33D-RETURN {{ .RedirectTo }}</p>');
 cpSync('supabase/functions/offering-media',join(work,'supabase/functions/offering-media'),{recursive:true});
 const denoImage='denoland/deno@sha256:3bf75873714baa410dcf7fabaf76d806d20f0ac8a7579df11577b4ed97416e34';
 const bootstrap=join(runnerEnv.RUNNER_TEMP,'s33d-cli-bootstrap.ts');
 assert.equal(sha(readFileSync(bootstrap)),'2dcc49db95b0cf05b1c3415dea328c20c6a80b3df1f6c49e4ed9a847134ba6ba');
 const cache=join(work,'supabase/functions/offering-media/.deno-cache');mkdirSync(cache,{recursive:true});
 // Dependency-only preparation, before issuing any local account/session keys.
 command('docker',['run','--rm','--user','0','-e','DENO_DIR=/cache','-v',cache+':/cache','-v',bootstrap+':/bootstrap.ts:ro',denoImage,'cache','/bootstrap.ts'],{quiet:true});
 const runtimeSettings=join(work,'runtime-settings.txt');writeFileSync(runtimeSettings,'DENO_DIR='+cache+'\n');
 const sdk=join(runnerEnv.RUNNER_TEMP,'s33d-service-sdk/node_modules/@supabase/supabase-js/dist/module/index.js');
 const bundle=await build({stdin:{contents:`export {createClient} from ${JSON.stringify(sdk)}`,resolveDir:repo,loader:'js'},bundle:true,write:false,format:'esm',platform:'browser',conditions:['browser'],target:'es2022'});
 writeFileSync(join(work,'supabase/functions/sdk.js'),bundle.outputFiles[0].contents);
 writeFileSync(join(work,'supabase/functions/offering-media/deno.json'),JSON.stringify({imports:{'https://esm.sh/@supabase/supabase-js@2.81.0':'../sdk.js'}}));
 // Docker internal bridges intentionally omit published-port NAT. Host-only TCP
 // relays reach container IPs on that isolated bridge; they do not add egress.
 const startup=spawn(cli,['start','--network-id',network,'-x','studio,realtime,imgproxy,logflare,vector,supavisor,edge-runtime'],{cwd:work,env:{...runnerEnv,DO_NOT_TRACK:'1',SUPABASE_INTERNAL_IMAGE_REGISTRY:'docker.io'},stdio:['ignore','pipe','pipe']});
 let startupOutput='';startup.stdout.on('data',b=>{startupOutput=(startupOutput+b).slice(-16000);});startup.stderr.on('data',b=>{startupOutput=(startupOutput+b).slice(-16000);});
 writeFileSync(statePath,JSON.stringify({project,network,work,cli,startupPID:startup.pid}));
 const startupDeadline=setTimeout(()=>startup.kill('SIGTERM'),180000);
 const completion=new Promise(resolve=>startup.once('close',code=>{clearTimeout(startupDeadline);resolve(code);}));
 for(const [port,container,targetPort]of [[54322,'db',5432],[54321,'kong',8000],[54324,'inbucket',8025]]){
  const server=createServer(socket=>{relaySockets.add(socket);socket.on('close',()=>relaySockets.delete(socket));const result=spawnSync('docker',['inspect',`supabase_${container}_${project}`],{encoding:'utf8'});if(result.status!==0){socket.destroy();return;}const ip=JSON.parse(result.stdout)[0].NetworkSettings.Networks[network]?.IPAddress;if(!ip){socket.destroy();return;}const remote=connect({host:ip,port:targetPort});remote.on('error',()=>socket.destroy());socket.on('error',()=>remote.destroy());socket.pipe(remote);remote.pipe(socket);});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});localProxies.push(server);
 }
 const startupCode=await completion;console.log('Local CLI startup completed: '+startupCode);if(startupCode!==0)throw new Error('Local CLI startup failed: '+redact(startupOutput));
 const env=JSON.parse(command(cli,['status','-o','json'],{cwd:work,quiet:true}));
 for(const [key,value]of Object.entries(env))if(/key|secret|url/i.test(key)&&typeof value==='string'){secrets.add(value);if(/key|secret/i.test(key))console.log(`::add-mask::${value}`);}
 console.log('Local service status acquired');
 const api=env.API_URL;localURL(api);localURL(env.DB_URL);
 const mail=env.INBUCKET_URL||'http://127.0.0.1:54324';localURL(mail);
 const edge=spawn(cli,['functions','serve','offering-media','--network-id',network,'--env-file',runtimeSettings,'--import-map',join(work,'supabase/functions/offering-media/deno.json')],{cwd:work,env:{...runnerEnv,DO_NOT_TRACK:'1',SUPABASE_INTERNAL_IMAGE_REGISTRY:'docker.io'},stdio:['ignore','pipe','pipe']});
 console.log('Starting unchanged local media runtime');
 let edgeLog='';edge.stdout.on('data',b=>{edgeLog=redact(edgeLog+b);});edge.stderr.on('data',b=>{edgeLog=redact(edgeLog+b);});
 writeFileSync(statePath,JSON.stringify({project,network,work,cli,edgePID:edge.pid}));
 const net=JSON.parse(docker(['network','inspect',network]))[0];assert(net.Internal,'Container egress is not isolated');
 const containers=Object.keys(net.Containers||{});assert(containers.length>=4,'Incomplete local stack');
 const images=[];
 for(const id of containers){const c=JSON.parse(docker(['inspect',id]))[0];assert.deepEqual(Object.keys(c.NetworkSettings.Networks),[network]);for(const binds of Object.values(c.NetworkSettings.Ports||{}))for(const b of binds||[])assert(['127.0.0.1','::1'].includes(b.HostIp),'Non-loopback published port');const im=JSON.parse(docker(['image','inspect',c.Image]))[0];images.push({image:c.Config.Image,digests:im.RepoDigests||[],id:c.Image});}
 const requests=[];const blocked=[];
 const safeFetch=async(input,options)=>{const value=typeof input==='string'?input:input.url;try{localURL(value);}catch{blocked.push('rejected-nonlocal');throw new Error('Nonlocal fixture connection blocked');}requests.push(new URL(value).pathname);return fetch(input,{...options,signal:options?.signal||AbortSignal.timeout(15000)});};
 const client=(token=null)=>createClient(api,env.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:safeFetch,headers:token?{Authorization:`Bearer ${token}`}:{}}});
 const admin=createClient(api,env.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:safeFetch}});
 const db=postgres(env.DB_URL,{max:4});
 const results=[];const ctx={api,mail,env,db,client,admin,safeFetch,secrets,results,work,network,requests,blocked,edge,edgeLog:()=>edgeLog};
 ctx.check=async(name,fn)=>{try{await fn();results.push({name,status:'PASS'});console.log('PASS '+name);}catch(e){results.push({name,status:'FAIL',error:redact(e.message),code:e.code});console.error('FAIL '+name+': '+redact(e.message));}};
 console.log('Local-only service containment verified');
 // Readiness is a real endpoint response; JWT validation is not disabled.
 try{await waitFor(async()=>{try{return (await safeFetch(api+'/functions/v1/offering-media',{method:'POST',headers:{apikey:env.ANON_KEY,Authorization:`Bearer ${env.ANON_KEY}`,'Content-Type':'application/json'},body:'{}'})).status===400;}catch{return false;}},'actual media runtime',100);}catch(error){throw new Error(error.message+': '+edgeLog);}
 const edgeContainer=JSON.parse(docker(['inspect',`supabase_edge_runtime_${project}`]))[0];assert.deepEqual(Object.keys(edgeContainer.NetworkSettings.Networks),[network]);
 const functionConfig=JSON.parse(edgeContainer.Config.Env.find(v=>v.startsWith('SUPABASE_INTERNAL_FUNCTIONS_CONFIG=')).split('=').slice(1).join('='));assert(functionConfig['offering-media'].verifyJWT);assert(functionConfig['offering-media'].importMapPath.endsWith('/offering-media/deno.json'));
 const edgeImage=JSON.parse(docker(['image','inspect',edgeContainer.Image]))[0];images.push({image:edgeContainer.Config.Image,digests:edgeImage.RepoDigests||[],id:edgeContainer.Image});
 ctx.receipt={dependencyPreparationImage:denoImage,bootstrapSHA256:sha(readFileSync(bootstrap)),cli:'2.81.3',sdk:'2.81.0 offline bundle',internalNetwork:true,loopbackPorts:true,images,mediaSourceHash:sha(readFileSync('supabase/functions/offering-media/index.ts')),sdkHash:sha(bundle.outputFiles[0].contents)};
 return ctx;
}

async function run(){let ctx;try{ctx=await start();await (await import('./grove.mjs')).runGrove(ctx);if(existsSync(join(repo,'scripts/audit-tests/http/founding.mjs')))await(await import('./founding.mjs')).runFounding(ctx);assert.equal(ctx.blocked.length,0,'Unexpected nonlocal request attempt');ctx.receipt.results=ctx.results;ctx.receipt.localRequests=ctx.requests.length;ctx.receipt.nonlocalRequests=0;writeFileSync(join(reportDir,'acceptance.json'),JSON.stringify(ctx.receipt,null,2)+'\n');if(ctx.results.some(r=>r.status!=='PASS'))process.exitCode=1;}catch(e){console.error('FAIL isolated setup: '+redact(e.message));if(ctx)writeFileSync(join(reportDir,'acceptance.json'),JSON.stringify({...ctx.receipt,results:ctx.results,setupFailure:redact(e.message)},null,2)+'\n');process.exitCode=1;}finally{if(ctx){ctx.edge.kill('SIGTERM');await ctx.db.end({timeout:2});}await cleanup();}}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 process.once('SIGTERM',()=>{void cleanup().finally(()=>process.exit(124));});
 if(process.argv.includes('--cleanup'))await cleanup();else await run();
}
