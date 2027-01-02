// A second, freshly initialised socket-only database. Never reuse the Auth database.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import postgres from 'postgres';

export async function withField(bin,exercise) {
  const root=await mkdtemp('/tmp/field03-'), data=join(root,'data');
  const command=(name,...args)=>execFileSync(join(bin,name),args,{
    cwd:root,env:{PATH:process.env.PATH,LC_ALL:'C'},stdio:'pipe'});
  let db,started=false;
  const load=name=>readFile(new URL(name+'.sql',import.meta.url),'utf8');
  try{
    command('initdb','-U','fixture_owner','-D',data,'--locale=C','-E','UTF8','-A','trust');
    command('pg_ctl','-D',data,'-w','-l',join(root,'server.log'),'-o',"-k "+root+" -h ''",'start');
    started=true;
    db=postgres({path:join(root,'.s.PGSQL.5432'),database:'postgres',username:'fixture_owner',max:2,prepare:false,onnotice:()=>{}});
    const [cfg]=await db`select current_setting('listen_addresses') l, current_setting('data_directory') d`;
    assert.equal(cfg.l,'');
    const {realpath}=await import('node:fs/promises');
    assert.equal(await realpath(cfg.d),await realpath(data));
    const install=source=>db.begin(async tx=>{
      await tx.unsafe(source.replace(/^begin;$/m,'').replace(/^commit;$/m,'')).simple();
    });
    for(const n of ['fixture','source-triggers','writer','audience'])await install(await load(n));
    const pre=await load('preflight');
    await install((await load('containment')).replace('begin;',()=>pre));
    const scoped=(a,fn)=>db.begin(async tx=>{
      await tx`set local role field_gateway`;
      await tx`select set_config('test.actor',${a},true)`;
      return fn(tx);
    });
    const save=(a,id,body,hash)=>scoped(a,async tx=>{
      const [r]=await tx`select field_private.save(${id},${tx.json(body)},${hash}) receipt`;
      return r.receipt;
    });
    const digest=(a,id)=>scoped(a,async tx=>(await tx`select field_private.original_digest(${id}) h`)[0].h);
    const withdraw=async(a,id)=>db.begin(async tx=>{
      await tx`set local role authenticated`;
      await tx`select set_config('test.actor',${a},true)`;
      return (await tx`delete from public.trees where id=${id} returning id`).length;
    });
    const totals=async()=> (await db`select
      (select count(*)::int from trees) as trees,
      (select count(*)::int from tree_checkins) as encounters,
      (select count(*)::int from field_private.receipts) as receipts,
      (select coalesce(sum(trees_mapped),0)::int from species_badges) as badges,
      (select coalesce(sum(amount),0)::int from species_heart_transactions) as species,
      (select coalesce(sum(amount),0)::int from heart_transactions) as hearts,
      (select coalesce(sum(current_streak),0)::int from wanderer_streaks) as streak`)[0];
    await exercise({save,digest,withdraw,totals});
  } finally {
    try{if(db)await db.end({timeout:2});}
    finally{
      if(started)command('pg_ctl','-D',data,'-m','fast','-w','stop');
      await rm(root,{recursive:true});
    }
  }
}
