import test from 'node:test';import assert from 'node:assert/strict';
import {readPublic,loadSource,parseJsonFeed} from '../worker/sources';
import {defaultDiscovery,sourceCatalog,validateSettings} from '../shared/discovery';
import {createTestRuntime,syntheticProfile} from './harness';
import {scanSource,discoveryWrite,getDiscovery,saveSettings,relevant} from '../worker/discovery';
test('network failures retry twice, retain timeout and TLS controls, and recover on third attempt',async()=>{
 let calls=0;assert.equal(await readPublic('https://example.com',async(_url,options)=>{calls++;assert.equal(options?.redirect,'manual');assert.ok(options?.signal);if(calls<3)throw Object.assign(new Error('fetch failed'),{cause:{code:'ECONNRESET'}});return new Response('ok');}),'ok');assert.equal(calls,3);
 calls=0;await assert.rejects(readPublic('https://example.com',async()=>{calls++;throw new DOMException('timed out','TimeoutError');}),/timeout.*3 attempt/i);assert.equal(calls,3);
 calls=0;await assert.rejects(readPublic('https://example.com',async()=>{calls++;throw Error('TLS certificate validation failed');}),/certificate.*1 attempt/);assert.equal(calls,1);
});
test('response transfer failures retry; 403, 404, 410, 429 and Retry-After never cause immediate retries',async()=>{
 let calls=0;assert.equal(await readPublic('https://example.com',async()=>{calls++;return calls===1?new Response(new ReadableStream({start(c){c.error(Error('socket reset'));}})):new Response('complete');}),'complete');assert.equal(calls,2);
 for(const status of [403,404,410,429,503]){calls=0;await assert.rejects(readPublic('https://example.com',async()=>{calls++;return new Response('',{status,headers:status===503?{'Retry-After':'90'}:{}});}),new RegExp('HTTP '+status));assert.equal(calls,1);}
});
test('attempt counts and understandable DNS/TLS failure messages survive adapter wrapping',async()=>{
 const s=defaultDiscovery().sources.find(s=>s.provider==='remoteok')!;
 await assert.rejects(loadSource(s,async()=>{throw Object.assign(new Error('fetch failed'),{cause:{code:'ECONNRESET'}});}),e=>e instanceof Error&&/TLS\/connection reset.*3 attempt/.test(e.message)&&(e as any).failedRequests===3);
});
test('repeated failures pause only that source; settings, backup validation and subsequent scans still work',async()=>{
 const rt=await createTestRuntime();try{const db=rt.db as unknown as D1Database,d=defaultDiscovery();for(const s of d.sources)if(['remoteok','jobicy'].includes(s.provider))s.enabled=true;await discoveryWrite(db,d).run();
 for(let i=0;i<3;i++){const state=await getDiscovery(db);state.sources.forEach(s=>s.nextScan='');await discoveryWrite(db,state).run();const run=await scanSource(db,'remoteok',syntheticProfile,async()=>new Response('',{status:403}));assert.equal(run.status,'failed');}
 let state=await getDiscovery(db);const paused=state.sources.find(s=>s.provider==='remoteok')!;assert.equal(paused.enabled,false);assert.match(paused.pauseReason!,/3 consecutive.*HTTP 403/);assert.equal(state.sources.find(s=>s.provider==='jobicy')!.enabled,true);
 assert.equal(sourceCatalog(state.sources).find(s=>s.provider==='remoteok')!.enabled,false);assert.equal(validateSettings({...state,sources:state.sources.map(s=>s.id==='remoteok'?{...s,enabled:true}:s)}).sources.find(s=>s.id==='remoteok')!.enabled,false);
 const good=await scanSource(db,'jobicy',syntheticProfile,async()=>Response.json({jobs:[]}));assert.equal(good.status,'success');
 state=await getDiscovery(db);const retry=state.sources.find(s=>s.id==='remoteok')!;retry.enabled=true;retry.pauseReason='';await saveSettings(db,state);state=await getDiscovery(db);assert.equal(state.sources.find(s=>s.id==='remoteok')!.enabled,true);assert.equal(state.sources.find(s=>s.id==='remoteok')!.nextScan,retry.nextScan);
 }finally{await rt.mf.dispose();}
});
test('Greenhouse explicit fully-remote titles do not erase country restrictions or original dates',()=>{
 const source={id:'sample',provider:'greenhouse' as const,board:'sample',region:'global' as const,enabled:true,lastSuccess:'',nextScan:''};
 const v=parseJsonFeed(source,{jobs:[{id:1,title:'Java Engineer (Fully Remote)',location:{name:'Brazil'},content:'SYNTHETIC Java',absolute_url:'https://example.com/1',first_published:'2026-10-26',updated_at:'2026-12-08'}]}).jobs[0];assert.equal(v.remote,true);assert.equal(v.location,'Brazil');assert.equal(v.postedDate,'2026-10-26');
});

test('software sales titles do not pass software engineering keyword matching',()=>{assert.equal(relevant({id:'x',title:'Software Sales Specialist, Java - North America (Remote)',company:'SAMPLE',description:'Java Spring Boot software',location:'Remote',remote:true,postedDate:'',employment:'',sourceUrl:'https://example.com/x',applicationUrl:'https://example.com/x'},['Java','Spring Boot'],['Myanmar']),false);});
