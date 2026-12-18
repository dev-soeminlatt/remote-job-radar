import test from 'node:test';import assert from 'node:assert/strict';
import worker from '../worker/index';import {validateProduction} from '../worker/production';
import {createTestRuntime} from './harness';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {Miniflare} from 'miniflare';import {createRequire} from 'node:module';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
const {MockAgent}=createRequire(import.meta.resolve('miniflare'))('undici');

const configuration={LOCAL_ONLY:'false',PUBLIC_ORIGIN:'https://remote-job-radar-private.synthetic.workers.dev',ACCESS_ISSUER:'https://sample.cloudflareaccess.com',ACCESS_AUDIENCE:'sample-audience',ACCESS_OWNER_EMAIL:'sample@example.com',CRON_ENABLED:'false',GMAIL_ENABLED:'false',ASSETS:{fetch:async()=>new Response('SAMPLE')} as Fetcher};
test('production configuration fails closed and disables all work when required configuration is absent',async()=>{
 const rt=await createTestRuntime();const env={...configuration,DB:rt.db as unknown as D1Database};
 try {
  assert.doesNotThrow(()=>validateProduction(env));
  for(const change of [{DB:undefined},{ASSETS:undefined},{ACCESS_OWNER_EMAIL:''},{ACCESS_ISSUER:''},{PUBLIC_ORIGIN:''},{CRON_ENABLED:'yes'},{GMAIL_ENABLED:'true'},{GMAIL_ENABLED:'true',GMAIL_CLIENT_ID:'sample',GMAIL_CLIENT_SECRET:'sample',GMAIL_ENCRYPTION_KEY:'bad'}]){
   const bad={...env,...change} as typeof env;assert.throws(()=>validateProduction(bad));assert.equal((await worker.fetch(new Request(configuration.PUBLIC_ORIGIN+'/api/jobs'),bad)).status,503);
  }
  const secrets={...env,GMAIL_ENABLED:'true',GMAIL_CLIENT_ID:'sample',GMAIL_CLIENT_SECRET:'sample',GMAIL_ENCRYPTION_KEY:Buffer.alloc(32,1).toString('base64url')};assert.doesNotThrow(()=>validateProduction(secrets));
  assert.equal((await worker.fetch(new Request(configuration.PUBLIC_ORIGIN+'/api/jobs'),env)).status,401);
  const before=await rt.db.prepare('SELECT generation FROM meta').first('generation');
  await worker.scheduled({} as ScheduledController,{...env,DB:undefined} as any); // Disabled: no database access.
  assert.equal(await rt.db.prepare('SELECT generation FROM meta').first('generation'),before);
  await assert.rejects(worker.scheduled({} as ScheduledController,{...env,CRON_ENABLED:'true',ACCESS_OWNER_EMAIL:''}));
  await worker.scheduled({} as ScheduledController,{...env,CRON_ENABLED:'true'});
  const scheduler=JSON.parse((await rt.db.prepare('SELECT data FROM scheduler WHERE id=1').first('data')) as string);assert.ok(scheduler.heartbeat);assert.equal(scheduler.runs.length,0);
  assert.equal((await rt.db.prepare('SELECT count(*) n FROM jobs').first('n')),0);
 }finally{await rt.mf.dispose();}
});
test('production template preserves local separation, configured D1, exact migration path and gated Cron',async()=>{
 const prod=ts.parseConfigFileTextToJson('prod',await readFile('wrangler.production.example.jsonc','utf8')).config;
 const local=JSON.parse(await readFile('wrangler.jsonc','utf8'));
 assert.equal(prod.vars.LOCAL_ONLY,'false');assert.equal(local.vars.LOCAL_ONLY,'true');assert.notEqual(prod.d1_databases[0].database_id,local.d1_databases[0].database_id);
 assert.equal(prod.vars.CRON_ENABLED,'false');assert.equal(prod.vars.GMAIL_ENABLED,'false');assert.equal(prod.workers_dev,true);assert.equal(prod.preview_urls,false);assert.equal(prod.assets.run_worker_first,true);
 assert.deepEqual(prod.triggers.crons,['* * * * *']);assert.equal(prod.d1_databases[0].migrations_dir,'migrations');assert.ok(!prod.routes);assert.ok(!prod.vars.GMAIL_CLIENT_SECRET);
});
test('packaged Worker validates Access in the local Workers runtime before assets and APIs',async()=>{
 const {build}=await import('esbuild');const result=await build({entryPoints:['worker/index.ts'],bundle:true,format:'esm',write:false,platform:'browser',target:'es2022'});
 const pair=await generateKeyPair('RS256');const jwk={...await exportJWK(pair.publicKey),kid:'production-sample',alg:'RS256',use:'sig'};
 const mock=new MockAgent();mock.disableNetConnect();mock.get(configuration.ACCESS_ISSUER).intercept({path:'/cdn-cgi/access/certs',method:'GET'}).reply(200,JSON.stringify({keys:[jwk]}),{headers:{'content-type':'application/json'}}).persist();
 const {ASSETS,...bindings}=configuration;
 const mf=new Miniflare({modules:true,script:result.outputFiles[0].text,compatibilityDate:'2026-01-01',host:'127.0.0.1',port:0,fetchMock:mock,bindings,d1Databases:{DB:'synthetic-production'},serviceBindings:{ASSETS:async()=>new Response('SYNTHETIC ASSET')}});
 try {
  await mf.ready;const db=await mf.getD1Database('DB');const {readdir}=await import('node:fs/promises');
  for(const file of (await readdir('migrations')).filter(x=>x.endsWith('.sql')).sort())await db.batch((await readFile('migrations/'+file,'utf8')).split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
  const jwt=await new SignJWT({email:configuration.ACCESS_OWNER_EMAIL}).setProtectedHeader({alg:'RS256',kid:'production-sample'}).setIssuer(configuration.ACCESS_ISSUER).setAudience(configuration.ACCESS_AUDIENCE).setSubject('synthetic-owner').setIssuedAt().setExpirationTime('5m').sign(pair.privateKey);
  for(const path of ['/','/nested/route','/api/jobs'])assert.equal((await mf.dispatchFetch(configuration.PUBLIC_ORIGIN+path)).status,401);
  const headers={'Cf-Access-Jwt-Assertion':jwt};
  assert.equal(await (await mf.dispatchFetch(configuration.PUBLIC_ORIGIN+'/',{headers})).text(),'SYNTHETIC ASSET');
  const jobs=await mf.dispatchFetch(configuration.PUBLIC_ORIGIN+'/api/jobs',{headers});assert.equal(jobs.status,200);assert.deepEqual(await jobs.json(),[]);
  assert.equal((await mf.dispatchFetch('https://sample.workers.dev/',{headers})).status,403);
  assert.equal((await mf.dispatchFetch(configuration.PUBLIC_ORIGIN+'/api/jobs',{method:'POST',headers:{...headers,Origin:'https://evil.example'}})).status,403);
 }finally{await mf.dispose();}
});
