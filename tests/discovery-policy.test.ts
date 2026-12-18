import test from 'node:test';import assert from 'node:assert/strict';
import {discoveryExclusion,discoveryView,workRestriction} from '../shared/discovery-policy';
import {emptyJob,type Job} from '../shared/model';import {evaluate} from '../shared/domain';import {insights} from '../shared/insights';
import {createTestRuntime,syntheticProfile} from './harness';import {defaultDiscovery,validateSettings,sourceCatalog} from '../shared/discovery';
import {scanSource,discoveryWrite,relevant,classify} from '../worker/discovery';import {sourceBlock} from '../shared/scheduler';
const now=Date.parse('2026-12-07T12:00:00Z');
const job=(patch:Partial<Job>={}):Job=>{const raw={...emptyJob(),id:'synthetic',source:'Jobicy',title:'Senior Java Engineer',description:'Java Spring Boot',remoteScope:'Worldwide' as const,remoteEvidence:'Worldwide remote',postedDate:'2026-12-07',createdAt:new Date(now).toISOString(),...patch};return {...raw,evaluation:evaluate(raw,syntheticProfile)};};
test('original posting dates: inclusive 90-day boundary, unknown, future and no import-date fallback',()=>{
 assert.equal(discoveryExclusion(job({postedDate:'2026-09-08'}),now),'');
 assert.equal(discoveryExclusion(job({postedDate:'2026-09-07'}),now),'Older than 90 days');
 assert.equal(discoveryExclusion(job({postedDate:''}),now),'Unknown Posted Date');
 assert.equal(discoveryExclusion(job({postedDate:'2026-12-08'}),now),'Future posted date');
});
test('mandatory remote/geographic exclusions and unknown eligibility',()=>{
 for(const [remoteScope,reason] of [['On-site','Onsite'],['Hybrid','Hybrid / office attendance'],['Relocation','Relocation required'],['Restricted elsewhere','Myanmar excluded']] as const)assert.equal(discoveryExclusion(job({remoteScope}),now),reason);
 for(const text of ['Must relocate to Singapore','Relocation is mandatory','Required to relocate'])assert.equal(workRestriction(text),'Relocation required');
 for(const text of ['Mandatory office attendance','2 days per week in the office','Required to work in our office'])assert.equal(workRestriction(text),'Hybrid / office attendance');
 assert.equal(workRestriction('Relocation is not required. Office equipment provided.'),'');
 assert.equal(discoveryExclusion(job({source:'We Work Remotely'}),now),'WWR excluded');
 assert.equal(discoveryExclusion(job({sourceUrl:'https://weworkremotely.com/remote-jobs/a'}),now),'WWR excluded');
 assert.equal(discoveryExclusion(job({remoteScope:'Remote unspecified',location:'Remote',remoteEvidence:'Confirm Myanmar eligibility with the employer.'}),now),'');
 assert.equal(discoveryExclusion(job({remoteScope:'Remote unspecified',location:'Remote',remoteEvidence:'Fully remote work is not established.'}),now),'Remote not established');
 const vacancy={id:'x',title:'Java Engineer',company:'SAMPLE',description:'Java',location:'US',remote:true,postedDate:'',employment:'',sourceUrl:'https://example.com/x',applicationUrl:'https://example.com/x'};
 assert.equal(relevant(vacancy,['Java'],['US']),false);assert.equal(classify({...vacancy,location:'Worldwide',description:'Must relocate to Singapore'}).remoteScope,'Relocation');
});
test('discovery views, search counters and summaries exclude hidden jobs but preserve tracking and reminders',()=>{
 const hidden=job({postedDate:'2020-01-01',status:'Applied',applicationDate:'2026-12-07',followUpDate:'2026-12-07'}),unknown=job({postedDate:''});
 for(const view of ['Overview','All jobs','Newly discovered','High priority','Manual review'])assert.equal(discoveryView(hidden,view,now),false);
 assert.equal(discoveryView(hidden,'Applied',now),true);assert.equal(discoveryView(hidden,'Saved records',now),true);
 assert.equal(discoveryView(unknown,'Overview',now),false);assert.equal(discoveryView(unknown,'Unknown Posted Date',now),true);
 const summary=insights([hidden,unknown,job()],[],[],'Last 24 Hours',now);assert.equal(summary.groups[0].count,1);assert.equal(summary.stats.find(s=>s.label==='Applications submitted')!.count,1);assert.equal(summary.followUps,1);
});
test('WWR cannot be re-enabled through settings, legacy backups, manual or scheduled scans',async()=>{
 const d=defaultDiscovery();d.sources[0].enabled=true;d.sources[0].lastSuccess=new Date().toISOString();assert.equal(validateSettings(d).sources[0].enabled,false);assert.equal(sourceCatalog(d.sources)[0].enabled,false);assert.match(sourceBlock(d.sources[0]),/WWR excluded/);
 const rt=await createTestRuntime();try{const db=rt.db as unknown as D1Database;await discoveryWrite(db,d).run();let calls=0;await assert.rejects(scanSource(db,'wwr',syntheticProfile,async()=>{calls++;throw Error('Must not fetch');}),/WWR excluded/);assert.equal(calls,0);}finally{await rt.mf.dispose();}
});
test('live-shaped scan counts exclusions, retains unknown dates separately, and prevents duplicate imports',async()=>{
 const rt=await createTestRuntime();try{const db=rt.db as unknown as D1Database,d=defaultDiscovery();d.sources.find(s=>s.provider==='jobicy')!.enabled=true;await discoveryWrite(db,d).run();
 const today=new Date().toISOString().slice(0,10),base={jobTitle:'Senior Java Engineer',companyName:'SAMPLE',jobDescription:'Java Spring Boot',jobGeo:'Worldwide',pubDate:today};
 const jobs=[{}, {pubDate:'2020-01-01'}, {pubDate:''}, {jobGeo:'US'}, {jobDescription:'Java hybrid role'}, {jobDescription:'Java relocation required'}, {jobDescription:'Java onsite role'}].map((p,i)=>({...base,...p,id:i+1,url:'https://example.com/'+i}));
 const fetcher=async()=>Response.json({jobs});const run=await scanSource(db,'jobicy',syntheticProfile,fetcher);assert.equal(run.status,'success');assert.equal(run.imported,2);assert.equal(run.relevant,1);assert.equal(run.filtered,5);assert.deepEqual(run.excluded,{'Older than 90 days':1,'Unknown Posted Date':1,'Myanmar excluded':1,'Hybrid / office attendance':1,'Relocation required':1,Onsite:1});
 const state=JSON.parse((await db.prepare('SELECT data FROM discovery').first<any>()).data);state.sources.forEach((s:any)=>s.nextScan='');await discoveryWrite(db,state).run();const again=await scanSource(db,'jobicy',syntheticProfile,fetcher);assert.equal(again.imported,0);assert.equal(again.duplicates,2);assert.equal((await db.prepare('SELECT COUNT(*) n FROM jobs').first<any>()).n,2);
 }finally{await rt.mf.dispose();}
});
