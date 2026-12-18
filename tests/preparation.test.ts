import test from 'node:test';import assert from 'node:assert/strict';
import {emptyJob,emptyPreparation,emailTemplates,type Job,type Contact} from '../shared/model';
import {evaluate,validateJob,validateProfile} from '../shared/domain';
import {addBusinessDays,composeUrl,generateEmail,recommendResume,validatePreparation} from '../shared/preparation';
import {createTestRuntime,syntheticProfile} from './harness';
const profile={...syntheticProfile,name:'SAMPLE Candidate',achievements:[{text:'SYNTHETIC: I delivered a sample Java service.',skills:['Java'],source:'SYNTHETIC resume achievement'}]};
const job=():Job=>{const raw={...emptyJob(),id:'sample',title:'Senior Java Full Stack Developer',company:'SAMPLE Company',description:'SYNTHETIC verified requirements',url:'https://example.com/jobs/sample',requirements:[{skill:'Java',category:0,mandatory:true,assessment:'resume' as const,evidence:'SAMPLE Java requirement'}],preparation:{...emptyPreparation(),verifiedDetails:true,detailsSource:'https://example.com/jobs/sample'}};return {...raw,evaluation:evaluate(raw,profile)};};
const contact=():Contact=>({id:'contact1',name:'SAMPLE Recruiter',email:'recruiter@example.com',linkedin:'https://example.com/profile',recruitmentEmail:'careers@example.com',website:'https://example.com',careers:'https://example.com/careers',source:'https://example.com/team',status:'publicly listed',verifiedDate:'2026-11-28',evidence:'SYNTHETIC professional directory',notes:''});
test('contacts validate evidence, dates, safe URLs, addresses and unique identities',()=>{
 const p=emptyPreparation();p.contacts=[contact(),{...contact(),id:'contact2',email:'second@example.com'}];assert.equal(validatePreparation(p).contacts.length,2);
 for(const bad of [{source:''},{verifiedDate:''},{verifiedDate:'2026-02-30'},{website:'javascript:alert(1)'},{email:'a@example.com\nb@example.com'}])assert.throws(()=>validatePreparation({...p,contacts:[{...contact(),...bad}]}));
 assert.throws(()=>validatePreparation({...p,contacts:[contact(),contact()]}));assert.doesNotThrow(()=>validatePreparation({...p,contacts:[{...contact(),status:'unverified',source:'',verifiedDate:''}]}));
 assert.equal(validateJob(job()).preparation?.contacts.length,0);assert.equal(validateJob({...job(),preparation:undefined}).preparation,undefined);
});
test('resume recommendations distinguish five roles, available files and provisional evidence',()=>{
 for(const [title,label] of [['Senior Java Full Stack Developer','Senior Java Full Stack Developer'],['Senior Java Developer','Senior Java Developer'],['Senior Backend Developer','Senior Backend Developer'],['Senior Full Stack Developer','Senior Full Stack Developer'],['Senior Software Engineer','Senior Software Engineer']]){const r=recommendResume({...job(),title,requirements:[],importReview:true},profile);assert.equal(r.label,label);assert.equal(r.available,label===profile.resumes[0].label);assert.match(r.reason,/Provisional/);}
 assert.equal(recommendResume(job(),{...profile,resumes:[]}).fallback,'');
});
test('six templates are factual, editable data with application and interview prerequisites',()=>{
 const j=job();assert.throws(()=>generateEmail(j,profile,'Application follow-up'),/application date/);assert.throws(()=>generateEmail(j,profile,'Interview follow-up'),/completed interview/);
 j.applicationDate='2026-11-27';j.status='Applied';j.interviews=[{at:'2026-11-01T12:00:00Z',timezone:'Asia/Rangoon',notes:'SAMPLE interview'}];
 for(const t of emailTemplates){const d=generateEmail(j,profile,t,contact());assert.match(d.body,/My preference is to work fully remotely from Myanmar/);assert.match(d.body,/9\+ years/);assert.match(d.body,/SYNTHETIC: I delivered/);assert.doesNotMatch(d.body,/salary|start date|attached/i);assert.match(d.body,/Dear SAMPLE Recruiter/);assert.equal(j.status,'Applied');}
 assert.match(generateEmail(j,profile,'Job application',{...contact(),status:'unverified'}).body,/Dear recruitment team/);
 j.preparation!.verifiedDetails=false;assert.throws(()=>generateEmail(j,profile,'Job application'),/Verify vacancy/);const generic=generateEmail(j,profile,'Remote opportunity enquiry');assert.doesNotMatch(generic.body,/SAMPLE Company|SYNTHETIC: I delivered/);
 const missing=generateEmail({...job()}, {...profile,achievements:undefined,name:undefined},'Job application');assert.match(missing.body,/\[Your name\]/);assert.doesNotMatch(missing.body,/SYNTHETIC: I delivered/);
 assert.throws(()=>validateProfile({...profile,achievements:[{text:'Unsupported',source:'',skills:['Invented']}]}));
});
test('business-day follow-ups and compose encoding never send email',()=>{
 assert.equal(addBusinessDays('2026-11-27',6),'2026-12-07');assert.equal(addBusinessDays('2026-11-28',5),'2026-12-04');
 const u=new URL(composeUrl({to:'sample@example.com',subject:'Java & Angular?',body:'Line one\nLine two #hello'} as any));assert.equal(u.origin,'https://mail.google.com');assert.equal(u.searchParams.get('body'),'Line one\nLine two #hello');assert.equal(u.searchParams.get('view'),'cm');assert.equal(u.searchParams.has('send'),false);
});
test('preparation persists, preserves manual history, restores and invalidates changed verified details',async()=>{
 const {mf,db}=await createTestRuntime();const call=async(path:string,method='GET',data?:unknown)=>{const r=await mf.dispatchFetch('http://127.0.0.1:8787/api'+path,{method,headers:{Origin:'http://127.0.0.1:4200','Content-Type':'application/json','X-Radar-Local':'1'},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json() as any};};
 try{let j=(await call('/jobs','POST',job())).data;const before=(await call(`/jobs/${j.id}/history`)).data;j.preparation.contacts=[contact(),{...contact(),id:'second'}];j.preparation.drafts=[{id:'draft',template:'Job application',contactId:'contact1',to:'recruiter@example.com',subject:'Edited subject',body:'Edited body',resume:'Senior Java Full Stack Developer',createdAt:new Date().toISOString(),sentDate:'',followUpDate:'',notes:'SAMPLE communication note'}];let r=await call(`/jobs/${j.id}`,'PUT',j);assert.equal(r.status,200);j=r.data;assert.equal(j.status,'Discovered');assert.equal(j.emailSentDate,'');j.preparation.drafts[0].sentDate='2026-11-28';j.emailSentDate='2026-11-28';j.followUpDate='2026-12-07';j=(await call(`/jobs/${j.id}`,'PUT',j)).data;assert.equal(j.status,'Discovered');assert.equal(j.applicationDate,'');assert.equal((await call(`/jobs/${j.id}/history`)).data.length,before.length+2);
 const snapshot=(await call('/backup')).data;const raw=JSON.parse((await db.prepare('SELECT data FROM jobs WHERE id=?').bind(j.id).first<any>())!.data);assert.equal(raw.preparation.drafts[0].body,'Edited body');
 const p=(await call('/restore/preview','POST',snapshot.backup)).data;assert.equal((await call('/restore','POST',{backup:snapshot.backup,expectedGeneration:p.generation})).status,200);assert.deepEqual((await call('/jobs')).data,[j]);assert.equal((await call(`/jobs/${j.id}/history`)).data.length,before.length+2);
 r=await call(`/jobs/${j.id}`,'PUT',{...j,description:'Changed facts'});assert.equal(r.status,200);assert.equal(r.data.preparation.verifiedDetails,false);assert.equal(r.data.preparation.drafts[0].body,'Edited body');assert.equal((await call('/jobs','POST',{...job(),url:j.url})).status,409);
 }finally{await mf.dispose();}
});
