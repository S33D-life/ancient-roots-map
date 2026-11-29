// Small test UI against real services. No intercepted/mocked service responses.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {sha} from './support.mjs';
export async function browserAcceptance(c,{grove,only,author,member,archiveRows=null}){
 const sdk=join(process.env.RUNNER_TEMP,'s33d-service-sdk/node_modules/@supabase/supabase-js/dist/module/index.js');
 const bundle=await build({stdin:{contents:`import {createClient} from ${JSON.stringify(sdk)};
 ${archiveRows?'import React from "react";import {createRoot} from "react-dom/client";import Download from "./src/components/life-groves/GroveArchiveDownload";':''}
 const client=createClient(${JSON.stringify(c.api)},${JSON.stringify(c.env.ANON_KEY)},{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 async function login(who){await client.auth.signOut();let account=window.accounts[who];if(account){let {error}=await client.auth.signInWithPassword(account);if(error)throw error;}let {data,error}=await client.from('life_grove_offerings').select('id,body_text').eq('life_grove_id',${JSON.stringify(grove)});if(error)throw error;document.querySelector('#memories').textContent=JSON.stringify(data);}
 for(let who of ['author','member','out'])document.getElementById(who).onclick=()=>login(who).catch(showError);
 function showError(error){document.querySelector('#error').textContent=error.message;}
 ${archiveRows?`window.fixtureClient=client;createRoot(document.getElementById('archiveRoot')).render(React.createElement(Download,{groveId:${JSON.stringify(grove)}}));`:''}
 `,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',tsconfig:'tsconfig.app.json',define:{'process.env.NODE_ENV':'"test"'},plugins:[{name:'real-local-client',setup(b){b.onResolve({filter:/^@\/integrations\/supabase\/client$/},a=>({path:a.path,namespace:'local-client'}));b.onLoad({filter:/.*/,namespace:'local-client'},()=>({loader:'js',contents:'export const supabase=new Proxy({},{get:(_,key)=>{const value=window.fixtureClient[key];return typeof value==="function"?value.bind(window.fixtureClient):value;}});'}));}}]});
 const server=createServer((req,res)=>{res.setHeader('Cache-Control','no-store');if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].contents);}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Fictional local service acceptance</title><button id="author">Author</button><button id="member">Member</button><button id="out">Sign out</button><div id="archiveRoot"></div><pre id="memories"></pre><p role="alert" id="error"></p><script src="/test.js"></script>');}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4355,'127.0.0.1',resolve);});
 try{for(const [name,type]of [['Chromium',chromium],['WebKit',webkit]])await c.check('Real-service '+name+' identity switch'+(archiveRows?' and actual archive download':''),async()=>{
  const browser=await type.launch();const context=await browser.newContext({acceptDownloads:true});const blocked=[];
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.protocol==='blob:'||u.protocol==='data:'||u.hostname==='127.0.0.1')return route.continue();blocked.push(u.origin);return route.abort();});
  try{const page=await context.newPage();await page.addInitScript(accounts=>{window.accounts=accounts;},{author:{email:author.email,password:author.password},member:{email:member.email,password:member.password}});await page.goto('http://127.0.0.1:4355');
   await page.getByRole('button',{name:'Author',exact:true}).click();await page.waitForFunction(id=>document.querySelector('#memories').textContent.includes(id),only);
   if(archiveRows){const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Download permitted memories and photos'}).click();const download=await pending;assert.equal(await download.failure(),null);const bytes=readFileSync(await download.path());const files=[];for(let offset=0;offset+512<=bytes.length;){const h=bytes.subarray(offset,offset+512);const file=h.subarray(0,100).toString().replace(/\0.*$/s,'');if(!file)break;const size=parseInt(h.subarray(124,136).toString().replace(/\0.*$/s,''),8);assert.equal(parseInt(h.subarray(100,108).toString(),8),0o600);files.push({name:file,bytes:bytes.subarray(offset+512,offset+512+size)});offset+=512+Math.ceil(size/512)*512;}
    const json=JSON.parse(files.find(f=>f.name==='memories.json').bytes);assert.equal(json.memories.length,archiveRows.length);assert.deepEqual(json.memories.map(m=>m.id).sort(),archiveRows.map(m=>m.id).sort());assert(json.memories.every(m=>!('media_url'in m)));for(const item of json.memories.filter(m=>m.photo)){const f=files.find(f=>f.name===item.photo);assert(f);assert.equal(sha(f.bytes),sha(c.photo));}assert(files.some(f=>f.name.startsWith('photos/')));c.receipt[name+'Archive']={files:files.map(f=>({name:f.name,sha256:sha(f.bytes),bytes:f.bytes.length})),archiveSHA256:sha(bytes),mode:'0600'};
    const target=archiveRows.find(m=>m.id===only);const path=target.media_url.split('/offerings-private/')[1];assert(path);const deleted=await c.admin.storage.from('offerings-private').remove([path]);assert.ifError(deleted.error);
    const unwanted=[];const onDownload=d=>unwanted.push(d.suggestedFilename());page.on('download',onDownload);
    try{await page.getByRole('button',{name:'Download permitted memories and photos'}).click();await page.getByRole('status').filter({hasText:'Export did not complete.'}).waitFor();assert.deepEqual(unwanted,[]);c.receipt[name+'Archive'].missingPhotoFailsClosed=true;}finally{page.off('download',onDownload);const restored=await page.evaluate(async({path,bytes})=>{const r=await window.fixtureClient.storage.from('offerings-private').upload(path,new Uint8Array(bytes),{contentType:'image/png'});return r.error?.message||null;},{path,bytes:[...c.photo]});assert.equal(restored,null);const checked=await page.evaluate(async id=>{const r=await window.fixtureClient.functions.invoke('offering-media',{body:{offering_id:id}});if(r.error)throw r.error;return [...new Uint8Array(await r.data.arrayBuffer())];},only);assert.equal(sha(Buffer.from(checked)),sha(c.photo));}

   }
   await page.getByRole('button',{name:'Member',exact:true}).click();await page.waitForFunction(id=>{const text=document.querySelector('#memories').textContent;return text&& !text.includes(id);},only);assert.equal(await page.locator('#error').textContent(),'');
   await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#memories').textContent==='[]');assert.deepEqual(blocked,[]);
  }finally{await context.close();await browser.close();}
 });}finally{await new Promise(resolve=>server.close(resolve));}
}
