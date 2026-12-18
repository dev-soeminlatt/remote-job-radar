import test from 'node:test';import assert from 'node:assert/strict';
import {createTestRuntime,syntheticProfile} from './harness';
import {scanSource,getDiscovery,saveSettings,discoveryWrite,classify,importJob,relevant} from '../worker/discovery';
import {parseWwr,readPublic,SourceError,type Vacancy} from '../worker/sources';
import {defaultDiscovery} from '../shared/discovery';
const rss=(id='1',title='Senior Java Engineer',link=`https://example.com/jobs/${id}`)=>`<rss><channel><item><guid>${id}</guid><title>SYNTHETIC Company: ${title}</title><link>${link}</link><region>Anywhere in the World</region><pubDate>Fri, 27 Nov 2026 00:00:00 GMT</pubDate><type>Full-Time</type><description>Java, Spring Boot and Angular. SYNTHETIC TEST ONLY.</description></item></channel></rss>`;
const fake=(text:string)=>async()=>{if(!text.startsWith('<rss>'))return new Response(text);return Response.json({jobs:parseWwr(text).jobs.map(v=>({id:v.id,jobTitle:v.title,companyName:v.company,jobDescription:v.description,jobGeo:v.location,url:v.applicationUrl,pubDate:v.postedDate,jobType:['Full-Time']}))});};
const seed=async(db:D1Database)=>{const d=defaultDiscovery();d.sources[0]={...d.sources[0],id:'feed',provider:'jobicy',enabled:true};d.sources=d.sources.filter(s=>s.id!=='jobicy');await discoveryWrite(db,d).run();};
test('Permitted feed complete discovery workflow: import, persistence, duplicates, history, backup and failures',async()=>{
  const rt=await createTestRuntime();const db=rt.db as unknown as D1Database;
  const ready=async()=>{const state=await getDiscovery(db);state.sources.forEach(s=>s.nextScan='');await discoveryWrite(db,state).run();};
  const api=async(path:string,method='GET',data?:unknown)=>{const r=await rt.mf.dispatchFetch('http://127.0.0.1:8787/api'+path,{method,headers:{Origin:'http://127.0.0.1:4200','Content-Type':'application/json','X-Radar-Local':'1'},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json() as any};};
  try{
    await seed(db);let run=await scanSource(db,'feed',syntheticProfile,fake(rss()) as typeof fetch);assert.equal(run.imported,1);assert.equal(run.status,'success');assert.equal(run.retrieved,1);assert.equal(run.relevant,1);
    let jobs=(await api('/jobs')).data;assert.equal(jobs[0].evaluation.eligibility,'Potentially eligible');assert.equal(jobs[0].importReview,true);assert.equal(jobs[0].evaluation.highPriority,false);assert.equal(jobs[0].sourceUrl,'https://example.com/jobs/1');assert.equal(jobs[0].postedDate,'2026-11-27');assert.equal((await api(`/jobs/${jobs[0].id}/history`)).data.length,1);
    await assert.rejects(scanSource(db,'feed',syntheticProfile,fake(rss()) as typeof fetch),/cooldown/);
    await ready();run=await scanSource(db,'feed',syntheticProfile,fake(rss('1','Renamed title','https://example.com/jobs/changed')) as typeof fetch);assert.equal(run.duplicates,1);assert.equal((await api('/jobs')).data.length,1);
    await ready();run=await scanSource(db,'feed',syntheticProfile,fake(rss('2')) as typeof fetch);assert.equal(run.imported,1);assert.equal(run.possibleDuplicates,1);jobs=(await api('/jobs')).data;assert.ok(jobs[1].duplicateReview);
    const saved=await api(`/jobs/${jobs[0].id}`,'PUT',{...jobs[0],status:'Applied',applicationDate:'2026-11-27',notes:'Manual notes preserved',changeReason:'Manual submission'});assert.equal(saved.status,200);
    await ready();run=await scanSource(db,'feed',syntheticProfile,fake(rss('1','Different role','https://example.com/jobs/1?utm_source=another')) as typeof fetch);assert.equal(run.duplicates,1);assert.equal((await api('/jobs')).data[0].notes,'Manual notes preserved');
    await ready();run=await scanSource(db,'feed',syntheticProfile,(async()=>new Response('limited',{status:429,headers:{'Retry-After':'7200'}})) as typeof fetch);assert.equal(run.status,'failed');assert.equal(run.failedRequests,1);assert.match(run.error,/429/);assert.ok(Date.parse((await getDiscovery(db)).sources[0].nextScan)>Date.now()+7100000);
    const snapshot=(await api('/backup')).data;assert.equal(snapshot.backup.discovery.listings.length,2);const preview=await api('/restore/preview','POST',snapshot.backup);assert.equal(preview.status,200);assert.equal((await api('/restore','POST',{backup:snapshot.backup,expectedGeneration:preview.data.generation})).status,200);assert.equal((await getDiscovery(db)).runs.length,5);
    await ready();run=await scanSource(db,'feed',syntheticProfile,fake('<html>changed schema</html>') as typeof fetch);assert.equal(run.status,'failed');assert.equal((await api('/jobs')).data.length,2);
  }finally{await rt.mf.dispose();}
});
test('eligibility and matching are conservative and resume-driven',()=>{
  const v:Vacancy={id:'1',title:'Senior JavaScript Engineer',company:'SAMPLE',description:'JavaScript required. Our customers are worldwide.',location:'Remote',sourceUrl:'https://example.com/1',applicationUrl:'https://example.com/1',postedDate:'',employment:'',remote:true};
  assert.equal(classify(v).remoteScope,'Remote unspecified');assert.equal(importJob(v,defaultDiscovery().sources[0],syntheticProfile,new Date().toISOString()).requirements.length,0);
  assert.equal(relevant(v,['Java'],['Myanmar']),false);
  assert.equal(classify({...v,location:'Worldwide',description:'Must be based in the US'}).remoteScope,'Restricted elsewhere');
  assert.equal(classify({...v,location:'APAC'}).remoteScope,'APAC');
  assert.equal(classify({...v,countries:['US']}).remoteScope,'Restricted elsewhere');
  assert.equal(classify({...v,countries:[],timezones:[0,1]}).remoteScope,'Conflicting evidence');
  assert.equal(classify({...v,countries:[],timezones:[6.5]}).remoteScope,'Worldwide');
  assert.equal(classify({...v,location:'Worldwide',description:'Worldwide except Myanmar'}).remoteScope,'Restricted elsewhere');
  assert.equal(classify({...v,location:'Worldwide',remote:false}).remoteScope,'Remote unspecified');
});
test('feed safety, error handling, retry cap and settings validation',async()=>{
  assert.throws(()=>parseWwr('<!DOCTYPE rss [<!ENTITY x "x">]><rss/>'),/unsafe/);
  let calls=0;await assert.rejects(readPublic('https://example.com',async()=>{calls++;return new Response('bad',{status:503});}),/503/);assert.equal(calls,3);
  calls=0;await assert.rejects(readPublic('https://example.com',async()=>{calls++;return new Response('forbidden',{status:403});}),/403/);assert.equal(calls,1);
  await assert.rejects(readPublic('https://example.com',async()=>{throw new Error('timeout');}),/timeout/);
  await assert.rejects(readPublic('https://example.com',fake('x'.repeat(5_000_001))),/5 MB/);
});
test('cross-platform identity, distinct requisitions, changing evidence, locks, expiry and deletion',async()=>{
  const rt=await createTestRuntime();const db=rt.db as unknown as D1Database;
  const api=async(path:string,method='GET',data?:unknown)=>{const r=await rt.mf.dispatchFetch('http://127.0.0.1:8787/api'+path,{method,headers:{Origin:'http://127.0.0.1:4200','Content-Type':'application/json','X-Radar-Local':'1'},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json() as any};};
  const ready=async()=>{const state=await getDiscovery(db);state.sources.forEach(s=>{s.nextScan='';if(['remoteok','himalayas'].includes(s.provider))s.enabled=true;});await discoveryWrite(db,state).run();};
  try{
    await seed(db);await scanSource(db,'feed',syntheticProfile,fake(rss()) as typeof fetch);await ready();
    let run=await scanSource(db,'remoteok',syntheticProfile,async()=>Response.json([{legal:'SYNTHETIC TERMS'},{id:'other',position:'Senior Java Engineer',company:'SYNTHETIC Company',description:'Java',location:'Worldwide',url:'https://remoteok.com/remote-jobs/synthetic-other',apply_url:'https://example.com/jobs/1?utm_source=test'}]));assert.equal(run.duplicates,1);assert.equal((await api('/jobs')).data.length,1);
    await ready();run=await scanSource(db,'feed',syntheticProfile,fake(rss('distinct-id','Senior Java Engineer','https://example.com/jobs/1')) as typeof fetch);assert.equal(run.imported,1);assert.equal(run.possibleDuplicates,1);assert.equal((await api('/jobs')).data.length,2);
    await ready();await scanSource(db,'feed',syntheticProfile,fake(rss().replace('Anywhere in the World','USA Only')) as typeof fetch);let jobs=(await api('/jobs')).data;assert.equal(jobs[0].evaluation.eligibility,'Unclear');assert.equal(jobs[0].importReview,true);assert.equal(jobs[0].remoteScope,'Conflicting evidence');
    await db.prepare('INSERT INTO scan_lock VALUES (1,?,?)').bind('test-lock',Date.now()+60000).run();assert.equal((await api('/discovery','PUT',defaultDiscovery())).status,409);assert.equal((await api(`/jobs/${jobs[0].id}`,'PUT',{...jobs[0],notes:'Must not save during scan'})).status,409);await db.prepare('DELETE FROM scan_lock').run();
    const until=Math.floor(Date.now()/1000)+3600;let requests=0;await ready();run=await scanSource(db,'himalayas',syntheticProfile,async()=>Response.json({jobs:requests++===0?[{guid:'https://himalayas.app/companies/sample/jobs/java',title:'Java Developer',companyName:'SYNTHETIC Himalayas',description:'SYNTHETIC Java content expires',applicationLink:'https://himalayas.app/companies/sample/jobs/java/apply',locationRestrictions:['Myanmar'],timezoneRestrictions:[6.5],expiryDate:until}]:[]}));assert.equal(run.imported,1);
    jobs=(await api('/jobs')).data;let h=jobs.find((j:any)=>j.source==='Himalayas');const saved=await api(`/jobs/${h.id}`,'PUT',{...h,status:'Applied',applicationDate:'2026-11-27',notes:'Keep personal note',changeReason:'Submitted manually'});assert.equal(saved.status,200);h=saved.data;h.sourceExpiresAt='2020-01-01T00:00:00Z';await db.prepare('UPDATE jobs SET data=? WHERE id=?').bind(JSON.stringify(h),h.id).run();
    h=(await api('/jobs')).data.find((j:any)=>j.id===h.id);assert.equal(h.vacancyClosed,true);assert.equal(h.status,'Applied');assert.equal(h.notes,'Keep personal note');assert.ok(h.sourceRemovedAt);assert.doesNotMatch(JSON.stringify((await api(`/jobs/${h.id}/history`)).data),/SYNTHETIC Java content expires/);
    assert.equal((await api(`/jobs/${h.id}`,'DELETE',{confirm:h.title,revision:h.revision})).status,200);const backup=await api('/backup');assert.equal(backup.status,200);assert.ok(!backup.data.backup.discovery.listings.some((l:any)=>l.jobId===h.id));
    const preview=await api('/restore/preview','POST',backup.data.backup);assert.equal(preview.status,200);assert.equal((await api('/restore','POST',{backup:backup.data.backup,expectedGeneration:preview.data.generation})).status,200);
  }finally{await rt.mf.dispose();}
});

test('Remotive six-hour cooldown survives network failure and duplicate-safe imports',async()=>{
 const rt=await createTestRuntime();const db=rt.db as unknown as D1Database;
 try{const state=defaultDiscovery();state.sources.forEach(s=>s.enabled=s.provider==='remotive');await saveSettings(db,state);
 const run=await scanSource(db,'remotive',syntheticProfile,async()=>new Response(null,{status:429,headers:{'Retry-After':'60'}}));assert.equal(run.status,'failed');const saved=await getDiscovery(db);assert.ok(Date.parse(saved.sources.find(s=>s.provider==='remotive')!.nextScan)-Date.now()>21500*1000);assert.equal((await db.prepare('SELECT COUNT(*) n FROM jobs').first<any>()).n,0);
 }finally{await rt.mf.dispose();}
});


