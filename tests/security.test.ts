import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import worker from '../worker/index';
import {oauthCookie,productionOrigin} from '../worker/security';
import {createTestRuntime} from './harness';
import {startOAuth,finishOAuth,scope,seal} from '../worker/gmail';

test('production identity, routes, host bypass, CSRF, key failures and security headers',async()=>{
 const pair=await generateKeyPair('RS256');const jwk={...await exportJWK(pair.publicKey),kid:'sample-key',alg:'RS256',use:'sig'};
 const previous=await generateKeyPair('RS256');const previousJwk={...await exportJWK(previous.publicKey),kid:'previous-key',alg:'RS256',use:'sig'};
 const env={LOCAL_ONLY:'false',PUBLIC_ORIGIN:'https://remote-job-radar-private.synthetic.workers.dev',ACCESS_ISSUER:'https://synthetic.cloudflareaccess.com',ACCESS_AUDIENCE:'sample-audience',ACCESS_OWNER_EMAIL:'owner@example.com',DB:{prepare(){throw new Error('Database reached');}} as unknown as D1Database,ASSETS:{fetch:async()=>new Response('<html>SAMPLE</html>',{headers:{'Content-Type':'text/html'}})} as Fetcher};
 const realFetch=globalThis.fetch;let calls=0;
 globalThis.fetch=async(input)=>{calls++;assert.equal(String(input),'https://synthetic.cloudflareaccess.com/cdn-cgi/access/certs');return Response.json({keys:[jwk,previousJwk]});};
 const token=async(overrides:Record<string,unknown>={},key=pair.privateKey,alg='RS256',kid='sample-key')=>new SignJWT({iss:env.ACCESS_ISSUER,aud:[env.ACCESS_AUDIENCE],sub:'sample-owner',email:env.ACCESS_OWNER_EMAIL,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+600,...overrides}).setProtectedHeader({alg,kid}).sign(key);
 const request=(path:string,jwt='',method='GET',headers:Record<string,string>={},host=env.PUBLIC_ORIGIN)=>worker.fetch(new Request(host+path,{method,headers:{...(jwt?{'Cf-Access-Jwt-Assertion':jwt}:{}),...headers}}),env);
 try {
  for(const path of ['/','/index.html','/main-ABC.js','/dashboard/deep','/api/jobs','/api/profile','/api/backup','/api/recovery','/api/discovery','/api/gmail','/api/gmail/callback','/api/scheduler','/api/unknown'])assert.equal((await request(path)).status,401,path);
  for(const path of ['/api/jobs','/api/restore','/api/restore/preview','/api/discovery/scan','/api/gmail/connect','/api/gmail/disconnect','/api/gmail/scan','/api/scheduler/tick'])assert.equal((await request(path,'','POST')).status,401,path);
  assert.equal(calls,0);
  const valid=await token();
  for(const path of ['/','/main-ABC.js','/dashboard/deep']){const r=await request(path,valid);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.match(r.headers.get('content-security-policy')!,/frame-ancestors 'none'/);assert.match(r.headers.get('strict-transport-security')!,/31536000/);assert.equal(r.headers.get('referrer-policy'),'no-referrer');}
  assert.equal(calls,1,'JWKS cached');
  // Access redirects back from its team domain as a cross-site document navigation.
  const navigation={'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};
  for(const path of ['/','/dashboard/deep'])assert.equal((await request(path,valid,'GET',navigation)).status,200,'authenticated top-level navigation');
  assert.equal((await request('/',valid,'GET',{'Sec-Fetch-Site':'none','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'})).status,200,'address-bar navigation');
  for(const headers of [
   {...navigation,'Sec-Fetch-Mode':'cors'}, {...navigation,'Sec-Fetch-Mode':'no-cors'},
   {...navigation,'Sec-Fetch-Dest':'iframe'}, {...navigation,'Sec-Fetch-Dest':'script'},
   {'Sec-Fetch-Site':'cross-site'}, {...navigation,Origin:'https://evil.example'}, {...navigation,Origin:'null'}
  ])assert.equal((await request('/',valid,'GET',headers)).status,403,'non-navigation and foreign Origin remain denied');
  assert.equal((await request('/api/jobs',valid,'GET',navigation)).status,403,'API navigation is not exempt');
  assert.equal((await request('/',valid,'POST',{...navigation,Origin:env.PUBLIC_ORIGIN,'X-Radar-Local':'1'})).status,403,'navigation cannot exempt writes');
  assert.equal((await request('/',valid,'HEAD',navigation)).status,403,'only browser GET navigation is exempt');
  assert.equal((await request('/','', 'GET',navigation)).status,401,'navigation requires JWT');
  assert.equal((await request('/',await token({email:'other@example.com'}),'GET',navigation)).status,403,'navigation requires owner');
  assert.equal((await request('/',valid,'GET',navigation,'https://other-worker.synthetic.workers.dev')).status,403,'navigation requires canonical host');
  assert.equal((await request('/',await token({},previous.privateKey,'RS256','previous-key'))).status,200,'rotated keys selected by kid');
  for(const patch of [{iss:'https://evil.example'},{aud:['wrong']},{exp:0},{exp:undefined},{nbf:Date.now()/1000+600},{iat:Date.now()/1000+600},{sub:''},{email:'other@example.com'}])assert.ok([401,403].includes((await request('/',await token(patch))).status),JSON.stringify(patch));
  const other=await generateKeyPair('RS256');assert.equal((await request('/',await token({},other.privateKey))).status,401);
  assert.equal((await request('/','not.a.jwt')).status,401);
  assert.equal((await request('/',await token({},pair.privateKey,'RS256','unknown'))).status,401);
  assert.equal((await request('/',await token({},new Uint8Array(32),'HS256'))).status,401);
  for(const host of ['https://radar-private.workers.dev','https://preview.radar-private.workers.dev','https://evil.example','http://radar.example.com','https://remote-job-radar-private.other-account.workers.dev','https://preview-remote-job-radar-private.synthetic.workers.dev','https://other-worker.synthetic.workers.dev','https://remote-job-radar-private.synthetic.workers.dev.evil.example'])assert.equal((await request('/',valid,'GET',{},host)).status,403);
  for(const headers of [{},{Origin:'https://evil.example','X-Radar-Local':'1'},{Origin:env.PUBLIC_ORIGIN},{Origin:env.PUBLIC_ORIGIN,'X-Radar-Local':'1','Sec-Fetch-Site':'cross-site'}])assert.equal((await request('/api/jobs',valid,'POST',headers)).status,403);
  assert.equal((await request('/',valid,'GET',{Origin:'https://evil.example'})).status,403);
  assert.equal((await request('/api/jobs',valid,'OPTIONS',{Origin:'https://evil.example'})).status,403);
  const callback=await request('/api/gmail/callback',valid,'GET',{'Sec-Fetch-Site':'cross-site'});assert.equal(callback.status,400);assert.doesNotMatch(await callback.text(),/Database reached/);
  const unavailable=await worker.fetch(new Request(env.PUBLIC_ORIGIN),{...env,ACCESS_AUDIENCE:''});assert.equal(unavailable.status,503);
  const noMode=await worker.fetch(new Request(env.PUBLIC_ORIGIN),{...env,LOCAL_ONLY:undefined});assert.equal(noMode.status,503);
  globalThis.fetch=async()=>{throw new Error('SAMPLE network failure');};
  const outage=await worker.fetch(new Request(env.PUBLIC_ORIGIN,{headers:{'Cf-Access-Jwt-Assertion':valid}}),{...env,ACCESS_ISSUER:'https://outage.cloudflareaccess.com'});assert.equal(outage.status,401);assert.doesNotMatch(await outage.text(),/SAMPLE/);
 }finally{globalThis.fetch=realFetch;}
});

test('production origin permits only the production Worker URL shape and exact configured origin',()=>{
 assert.equal(productionOrigin({PUBLIC_ORIGIN:'https://remote-job-radar-private.synthetic.workers.dev'}),'https://remote-job-radar-private.synthetic.workers.dev');
 for(const value of ['https://preview-remote-job-radar-private.synthetic.workers.dev','https://other.synthetic.workers.dev','https://synthetic.workers.dev','http://remote-job-radar-private.synthetic.workers.dev','https://remote-job-radar-private.synthetic.workers.dev/','https://remote-job-radar-private.synthetic.workers.dev:444','https://user@remote-job-radar-private.synthetic.workers.dev','https://*.synthetic.workers.dev'])assert.throws(()=>productionOrigin({PUBLIC_ORIGIN:value}));
});

test('production OAuth remains read-only, owner bound, encrypted and one-use',async()=>{
 const rt=await createTestRuntime();
 const env={LOCAL_ONLY:'false',GMAIL_ENABLED:'true',PUBLIC_ORIGIN:'https://remote-job-radar-private.synthetic.workers.dev',DB:rt.db as unknown as D1Database,GMAIL_CLIENT_ID:'SAMPLE',GMAIL_CLIENT_SECRET:'SAMPLE-SECRET',GMAIL_ENCRYPTION_KEY:Buffer.alloc(32,4).toString('base64url')};
 let exchanges=0;const fetcher:typeof fetch=async(_input,init)=>{exchanges++;assert.equal(new URLSearchParams(String(init?.body)).get('redirect_uri'),env.PUBLIC_ORIGIN+'/api/gmail/callback');return Response.json({access_token:'SAMPLE-ACCESS',refresh_token:'SAMPLE-REFRESH',expires_in:3600,scope});};
 try {
  await assert.rejects(startOAuth(env,true),/owner/);
  const start=await startOAuth(env,true,'owner-sub');const url=new URL(start.url);assert.equal(url.searchParams.get('scope'),scope);assert.equal(url.searchParams.get('redirect_uri'),env.PUBLIC_ORIGIN+'/api/gmail/callback');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  const callback=new URL(env.PUBLIC_ORIGIN+'/api/gmail/callback?code=SAMPLE&state='+start.state);
  await assert.rejects(finishOAuth(env,callback,'radar_oauth='+start.state,fetcher,'wrong-owner'),/state/);
  await assert.rejects(finishOAuth(env,callback,'',fetcher,'owner-sub'),/state/);assert.equal(exchanges,0);
  await finishOAuth(env,callback,'radar_oauth='+start.state,fetcher,'owner-sub');assert.equal(exchanges,1);
  await assert.rejects(finishOAuth(env,callback,'radar_oauth='+start.state,fetcher,'owner-sub'),/state/);
  assert.doesNotMatch(JSON.stringify(await rt.db.prepare('SELECT data FROM gmail_secrets').all()),/SAMPLE-ACCESS|SAMPLE-REFRESH/);
  assert.match(oauthCookie(start.state,true),/HttpOnly; SameSite=Lax; Path=\/api\/gmail; Max-Age=600; Secure/);
  assert.match(oauthCookie('',true),/Max-Age=0; Secure/);assert.doesNotMatch(oauthCookie(start.state,false),/Secure/);
  const expired=await seal(env,'pending',{state:'expired',verifier:'sample',owner:'owner-sub',expires:0});await rt.db.prepare('INSERT OR REPLACE INTO gmail_secrets VALUES (?,?)').bind('pending',expired).run();
  await assert.rejects(finishOAuth(env,new URL(env.PUBLIC_ORIGIN+'/api/gmail/callback?code=SAMPLE&state=expired'),'radar_oauth=expired',fetcher,'owner-sub'),/state/);assert.equal(exchanges,1);
 }finally{await rt.mf.dispose();}
});
