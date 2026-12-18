import test from 'node:test';import assert from 'node:assert/strict';
import {loadSource,parseJsonFeed,readPublic} from '../worker/sources';
import {defaultDiscovery,validateSettings,type Source,type Provider} from '../shared/discovery';
import {classify,importJob,relevant} from '../worker/discovery';
import {syntheticProfile} from './harness';
const source=(provider:Provider):Source=>({...defaultDiscovery().sources.find(s=>s.provider===provider)!,board:['greenhouse','lever','ashby'].includes(provider)?'synthetic':'',enabled:true});
const gh={id:123,title:'Senior Java Engineer',company_name:'SAMPLE Co',content:'<p>Java and Spring Boot</p>',location:{name:'Remote - United States'},absolute_url:'https://example.com/jobs/123',updated_at:'2026-11-27T00:00:00Z',first_published:'2026-11-20T00:00:00Z'};
const lever={id:'abc',text:'Backend Engineer',descriptionPlain:'SYNTHETIC Java',lists:[{text:'Requirements',content:'<li>Angular</li>'}],categories:{location:'Worldwide',commitment:'Full-time'},workplaceType:'remote',hostedUrl:'https://jobs.lever.co/synthetic/abc',applyUrl:'https://jobs.lever.co/synthetic/abc/apply'};
const ashby={id:'abc',title:'Full Stack Engineer',descriptionPlain:'SYNTHETIC Java',location:'Worldwide',isRemote:true,workplaceType:'Hybrid',isListed:true,publishedAt:'2026-11-20T12:00:00Z',jobUrl:'https://jobs.ashbyhq.com/synthetic/abc',applyUrl:'https://jobs.ashbyhq.com/synthetic/abc/application'};
const him={guid:'https://himalayas.app/companies/synthetic/jobs/java',title:'Java Engineer',companyName:'SAMPLE Co',description:'<p>SYNTHETIC Java</p>',locationRestrictions:['Myanmar'],timezoneRestrictions:[6.5],applicationLink:'https://himalayas.app/companies/synthetic/jobs/java/apply?ref=feed',pubDate:1795737600,expiryDate:1895737600};
test('provider contracts preserve attribution, true dates, identities and restrictions',()=>{
  const g=parseJsonFeed(source('greenhouse'),{jobs:[gh]}).jobs[0];assert.equal(g.company,'SAMPLE Co');assert.equal(g.postedDate,'2026-11-20');assert.equal(classify(g).remoteScope,'Restricted elsewhere');assert.equal(parseJsonFeed(source('greenhouse'),{jobs:[{...gh,first_published:undefined}]}).jobs[0].postedDate,'');
  const l=parseJsonFeed(source('lever'),[lever]).jobs[0];assert.match(l.description,/Angular/);assert.notEqual(l.sourceUrl,l.applicationUrl);assert.equal(l.postedDate,'');
  const a=parseJsonFeed(source('ashby'),{jobs:[ashby,{...ashby,isListed:false}]}).jobs;assert.equal(a.length,1);assert.equal(a[0].remote,false);assert.equal(classify(a[0]).remoteScope,'Hybrid');
  const h=parseJsonFeed(source('himalayas'),{jobs:[him]}).jobs[0];assert.equal(h.postedDate,'');assert.ok(h.updatedAt);assert.equal(h.applicationUrl,him.applicationLink);assert.equal(classify(h).remoteScope,'Myanmar');
  const r=parseJsonFeed(source('remoteok'),[{legal:'Attribution required'},{id:'42',position:'Java',company:'SAMPLE',description:'SYNTHETIC',location:'Worldwide',date:'2026-11-20',url:'https://remoteok.com/remote-jobs/sample-42'}]).jobs;assert.equal(r.length,1);assert.equal(r[0].id,'42');assert.equal(r[0].applicationUrl,r[0].sourceUrl);
  assert.throws(()=>parseJsonFeed(source('greenhouse'),{error:'changed schema'}),/schema/);
});
test('documented endpoints, Lever EU pagination, Himalayas short pages and request cap',async()=>{
  for(const provider of ['greenhouse','ashby','remoteok'] as const){let address='';const payload=provider==='greenhouse'?{jobs:[gh]}:provider==='ashby'?{jobs:[ashby]}:[{legal:'terms'}];const result=await loadSource(source(provider),async(url,options)=>{address=String(url);assert.equal(options?.method,undefined);assert.equal(options?.redirect,'manual');return Response.json(payload);});assert.ok(address.startsWith('https://'));assert.equal(result.partial,false);}
  const urls:string[]=[];await loadSource({...source('lever'),region:'eu'},async url=>{urls.push(String(url));return Response.json(urls.length===1?Array.from({length:100},(_,i)=>({...lever,id:String(i)})):[]);});assert.match(urls[0],/api\.eu\.lever\.co/);assert.match(urls[1],/skip=100/);
  let calls=0;const h=await loadSource(source('himalayas'),async()=>{calls++;return Response.json({jobs:calls<3?[him]:[],totalCount:1});},['Java']);assert.equal(calls,3);assert.equal(h.partial,false);assert.equal(h.jobs.length,2);
  calls=0;const capped=await loadSource(source('himalayas'),async()=>{calls++;return Response.json({jobs:[him]});},['Java']);assert.equal(calls,8);assert.equal(capped.partial,true);
});
test('unsafe source configuration, redirects and retry dates',async()=>{
  const d=defaultDiscovery();d.sources[3].enabled=true;assert.throws(()=>validateSettings(d),/board name/);d.sources[3].board='../../private';assert.throws(()=>validateSettings(d),/configuration/);
  assert.throws(()=>validateSettings({...defaultDiscovery(),sources:[defaultDiscovery().sources[0],{...defaultDiscovery().sources[0],id:'alias'}]}),/only once/);
  await assert.rejects(readPublic('https://example.com',async()=>new Response(null,{status:302,headers:{Location:'http://localhost:8787'}})),/302/);
  const retry=new Date(Date.now()+3*3600000).toUTCString();await assert.rejects(readPublic('https://example.com',async()=>new Response(null,{status:429,headers:{'Retry-After':retry}})),(e:any)=>e.retryAfter>10000);
});
test('live-derived patterns: home-based regions, encoded HTML, false REST and provisional worldwide',()=>{
  const parse=(location:string,content='&lt;p&gt;Java development with the rest of the team.&lt;/p&gt;')=>parseJsonFeed(source('greenhouse'),{jobs:[{...gh,location:{name:location},content}]}).jobs[0];
  const global=parse('Home based - Worldwide');assert.equal(global.remote,true);assert.doesNotMatch(global.description,/<p>/);
  const job=importJob(global,source('greenhouse'),syntheticProfile,new Date().toISOString());assert.equal(job.evaluation.eligibility,'Potentially eligible');assert.ok(!job.requirements.some(r=>r.skill==='REST APIs'));
  assert.equal(classify(parse('Home based - EMEA')).remoteScope,'Restricted elsewhere');assert.equal(relevant(parse('Home based - EMEA'),['Java'],['Worldwide','APAC']),false);
  assert.equal(classify(parse('Home Based - APAC; Home based - EMEA')).remoteScope,'APAC');
  for(const country of ['Norway','Canada','Home Based - Americas','Home Based - Shenzhen, China'])assert.equal(relevant(parse(country),['Java'],['Worldwide','APAC']),false);
  assert.equal(relevant({...global,title:'Java Engineering Manager'},['Java'],['Worldwide']),false);
  assert.equal(relevant({...global,title:'Web/App Test Engineer'},['Java'],['Worldwide']),false);
  const go=importJob(parse('Remote','Golang and REST APIs required'),source('greenhouse'),syntheticProfile,new Date().toISOString());assert.ok(go.evaluation.gaps.some(g=>g.includes('Go/Golang')));assert.ok(go.requirements.some(r=>r.skill==='REST APIs'));
});

test('Jobicy and Remotive public contracts retain attribution, salary and conservative geography',()=>{
 const j=parseJsonFeed(source('jobicy'),{jobs:[{id:7,jobTitle:'Senior Java Engineer',companyName:'SAMPLE',jobDescription:'Java Spring Boot',jobGeo:'APAC',url:'https://jobicy.com/jobs/7',pubDate:'2026-12-01T00:00:00Z',expiryDate:'2027-01-01',jobType:['Full-Time'],salaryCurrency:'USD',salaryMin:50000,salaryPeriod:'Yearly'}]}).jobs[0];
 assert.equal(j.applicationUrl,j.sourceUrl);assert.equal(j.postedDate,'2026-12-01');assert.match(j.salaryText!,/USD/);assert.equal(importJob(j,source('jobicy'),syntheticProfile,new Date().toISOString()).evaluation.eligibility,'Potentially eligible');
 const r=parseJsonFeed(source('remotive'),{jobs:[{id:8,title:'Java Engineer',company_name:'SAMPLE',description:'Java Spring Boot',candidate_required_location:'USA',url:'https://remotive.com/remote-jobs/sample-8',publication_date:'2026-12-01',salary:'$50 per hour',job_type:'full_time'}],'total-job-count':2});assert.equal(r.partial,true);assert.equal(r.jobs[0].employment,'full-time');assert.equal(classify(r.jobs[0]).remoteScope,'Restricted elsewhere');assert.match(importJob(r.jobs[0],source('remotive'),syntheticProfile,new Date().toISOString()).description,/Source salary/);
 assert.throws(()=>parseJsonFeed(source('jobicy'),{jobs:{}}),/schema/);
});

test('Jobicy cursor cap and repeated cursor rejection; Remotive uses a single attributed endpoint',async()=>{
 let calls=0;const urls:string[]=[];const result=await loadSource(source('jobicy'),async url=>{calls++;urls.push(String(url));return Response.json({jobs:[],hasMore:true,nextCursor:'cursor-'+calls});},['Spring Boot']);assert.equal(calls,3);assert.equal(result.partial,true);assert.match(urls[0],/tag=Spring\+Boot/);assert.match(urls[1],/cursor=cursor-1/);
 await assert.rejects(loadSource(source('jobicy'),async()=>Response.json({jobs:[],hasMore:true,nextCursor:'same'})),/cursor/);
 calls=0;await loadSource(source('remotive'),async url=>{calls++;assert.match(String(url),/^https:\/\/remotive.com\/api\/remote-jobs/);return Response.json({jobs:[]});});assert.equal(calls,1);
});

test('source catalogue includes verified boards, failed providers and preserves saved selections',async()=>{
 const {sourceCatalog,isVerified}=await import('../shared/discovery');const d=defaultDiscovery();d.sources[0].enabled=false;const all=sourceCatalog(d.sources);assert.equal(all.filter(isVerified).length,11);assert.ok(all.some(s=>s.provider==='himalayas'));assert.equal(all.find(s=>s.provider==='wwr')!.enabled,false);assert.deepEqual(sourceCatalog(all),all);assert.doesNotThrow(()=>validateSettings({...d,sources:all.map(s=>({...s,enabled:true}))}));
});
