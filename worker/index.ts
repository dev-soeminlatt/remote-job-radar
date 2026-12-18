import {authorize,AccessError,secureResponse,oauthCookie,productionOrigin,type SecurityEnv} from './security';
import {validateProduction} from './production';
import {insights,summaryRanges,type SummaryRange} from '../shared/insights';
import {getScheduler,schedulerStatus,saveScheduler,runDueScans,schedulerWrite,schedulerUnlocked} from './scheduler';
import {validateScheduler} from '../shared/scheduler';
import {gmailStatus,saveGmail,startOAuth,finishOAuth,disconnect,scanGmail,type GmailEnv} from './gmail';
import {expireListings,sanitizeExpiredBackup} from './retention';
import {getDiscovery,saveSettings,scanSource,discoveryWrite,validateDiscovery,unlocked} from './discovery';
import { canonicalUrl, storageUrl, sourceKey, evaluate, validateJob, validateProfile } from '../shared/domain';
import { type Backup, type HistoryEvent, type Job, type Profile } from '../shared/model';

interface Env extends GmailEnv,SecurityEnv {}
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const idPattern=/^[a-zA-Z0-9_-]{1,100}$/;
class HttpError extends Error { constructor(public status:number,message:string){super(message);} }
async function profile(db:D1Database):Promise<Profile> {
  const row=await db.prepare('SELECT data FROM profile WHERE id=1').first<{data:string}>();
  if(!row) throw new HttpError(503,'Run npm run setup to initialize the private candidate profile');
  return validateProfile(JSON.parse(row.data));
}
async function getJob(db:D1Database,id:string):Promise<Job> {
  const row=await db.prepare('SELECT data FROM jobs WHERE id=?').bind(id).first<{data:string}>();
  if(!row) throw new HttpError(404,'Job not found'); return JSON.parse(row.data);
}
async function digest(value:unknown) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function snapshot(db:D1Database) {
  // One atomic batch gives a consistent snapshot across all tables.
  const rows=await db.batch([
    db.prepare('SELECT data FROM profile WHERE id=1'),db.prepare('SELECT data FROM jobs ORDER BY id'),
    db.prepare('SELECT data FROM events ORDER BY id'),db.prepare('SELECT generation FROM meta WHERE id=1'),db.prepare('SELECT data FROM discovery WHERE id=1'),db.prepare('SELECT data FROM scheduler WHERE id=1')
  ]);
  const unpack=(index:number)=>rows[index].results.map((r:any)=>JSON.parse(r.data));
  const payload={formatVersion:1 as const,exportedAt:new Date().toISOString(),scheduler:validateScheduler(unpack(5)[0]),profile:unpack(0)[0],jobs:unpack(1),events:unpack(2),discovery:validateDiscovery(unpack(4)[0],unpack(1))};
  return {backup:{...payload,checksum:await digest(payload)},generation:(rows[3].results[0] as any).generation};
}
async function checkBackup(input:unknown):Promise<Backup> {
  const b=input as Backup;
  if(!b||b.formatVersion!==1||typeof b.exportedAt!=='string'||isNaN(Date.parse(b.exportedAt))||!Array.isArray(b.jobs)||!Array.isArray(b.events)||b.jobs.length>10000||b.events.length>100000) throw new Error('Unsupported or invalid backup');
  const {checksum,...payload}=b;
  if(typeof checksum!=='string'||await digest(payload)!==checksum) throw new Error('Backup checksum mismatch. File may be damaged or edited.');
  validateProfile(b.profile);validateScheduler(b.scheduler);
  const ids=new Set<string>(),urls=new Set<string>(),keys=new Set<string>(),eventIds=new Set<string>();
  for(const j of b.jobs) {
    validateJob(j);
    if(!idPattern.test(j.id)||ids.has(j.id)||!Number.isInteger(j.revision)||j.revision<1||isNaN(Date.parse(j.createdAt))||isNaN(Date.parse(j.updatedAt))) throw new Error('Invalid or duplicate job identity');
    // Preserve historical evaluations, but reject malformed values rather than trusting them in the UI.
    validateEvaluation(j.evaluation);
    ids.add(j.id); const url=storageUrl(j),key=sourceKey(j);
    if(url&&urls.has(url)||key&&keys.has(key)) throw new Error('Backup contains duplicate jobs');
    if(url) urls.add(url); if(key) keys.add(key);
  }
  for(const e of b.events) {
    if(!e||!idPattern.test(e.id)||eventIds.has(e.id)||!ids.has(e.jobId)||typeof e.at!=='string'||isNaN(Date.parse(e.at))||typeof e.kind!=='string'||typeof e.from!=='string'||typeof e.to!=='string'||typeof e.reason!=='string'||!Array.isArray(e.changed)||e.changed.some(k=>typeof k!=='string')) throw new Error('Invalid event or broken history reference');
    validateEvaluation(e.evaluation);eventIds.add(e.id);
  }
  validateDiscovery(b.discovery,b.jobs);
  return b;
}
function validateEvaluation(e:any) {
  if(!e||!validScore(e.score)||!validScore(e.technical)||!['Eligible','Potentially eligible','Unclear','Ineligible'].includes(e.eligibility)||typeof e.reason!=='string'||typeof e.highPriority!=='boolean'||!Number.isFinite(e.coverage)||e.coverage<0||e.coverage>100||!Array.isArray(e.gaps)||e.gaps.some((s:unknown)=>typeof s!=='string')||typeof e.rulesVersion!=='string'||typeof e.profileVersion!=='string'||!Array.isArray(e.breakdown)||e.breakdown.some((r:any)=>typeof r.name!=='string'||typeof r.detail!=='string'||typeof r.known!=='boolean'||!Number.isFinite(r.weight)||r.weight<0||!Number.isFinite(r.fraction)||r.fraction<0||r.fraction>1)) throw new Error('Invalid stored evaluation');
}
const validScore=(value:unknown)=>value===null||typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=100;
async function body(request:Request) {
  if(!request.headers.get('content-type')?.startsWith('application/json')) throw new HttpError(415,'JSON required');
  const reader=request.body?.getReader(); if(!reader) throw new HttpError(400,'Request body required');
  const chunks:Uint8Array[]=[];let size=0;
  while(true) {const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>20_000_000){await reader.cancel();throw new HttpError(413,'Maximum request size is 20 MB');}chunks.push(value);}
  const combined=chunks.length===1?chunks[0]:new Uint8Array(size);
  if(chunks.length!==1){let offset=0;for(const c of chunks){combined.set(c,offset);offset+=c.length;}}
  try{return JSON.parse(new TextDecoder().decode(combined));}catch{throw new Error('Invalid JSON');}
}
function guard(db:D1Database,generation:number) {return db.prepare('INSERT OR REPLACE INTO guard SELECT 1, CASE WHEN generation=? THEN 1 ELSE 0 END FROM meta WHERE id=1').bind(generation);}
const bump=(db:D1Database)=>db.prepare('UPDATE meta SET generation=generation+1 WHERE id=1');
function jsonBatches(rows:unknown[]):string[] {
  const batches:string[]=[];let items:string[]=[];let size=0;
  for(const row of rows){const text=JSON.stringify(row);if(size+text.length>250000&&items.length){batches.push('['+items.join(',')+']');items=[];size=0;}items.push(text);size+=text.length+1;}
  if(items.length)batches.push('['+items.join(',')+']');return batches;
}
function recoveryWrites(db:D1Database,backup:Backup) {
  const text=JSON.stringify(backup);const writes=[db.prepare('DELETE FROM recovery')];
  for(let i=0;i<text.length;i+=250000)writes.push(db.prepare('INSERT INTO recovery VALUES (?,?)').bind(i/250000,JSON.stringify(text.slice(i,i+250000))));
  return writes;
}

async function handle(request:Request,env:Env,owner:string):Promise<Response> {
    const url=new URL(request.url),method=request.method,path=url.pathname;
    if(!path.startsWith('/api/')) {
      if(env.LOCAL_ONLY==='false'&&env.ASSETS&&['GET','HEAD'].includes(method))return env.ASSETS.fetch(request);
      return json({error:'Not found'},404);
    }
    try {
      if(path==='/api/gmail/callback'&&method==='GET') {
        try{await finishOAuth(env,url,request.headers.get('cookie')||'',fetch,owner);return new Response(null,{status:303,headers:{Location:env.LOCAL_ONLY==='false'?productionOrigin(env)+'/':'http://127.0.0.1:4200/','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Set-Cookie':oauthCookie('',env.LOCAL_ONLY==='false')}});}catch(error){return new Response('Gmail connection failed: '+(env.LOCAL_ONLY==='false'?'Authorization failed':error instanceof Error?error.message:'Authorization failed')+'. Return to Remote Job Radar to retry.',{status:400,headers:{'Content-Type':'text/plain','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});}
      }
      await expireListings(env.DB);
      if(path==='/api/insights'&&method==='GET'){const range=(url.searchParams.get('range')||'Today') as SummaryRange;if(!summaryRanges.includes(range))throw new Error('Invalid summary range');const rows=await env.DB.batch([env.DB.prepare('SELECT data FROM jobs'),env.DB.prepare('SELECT data FROM events')]);return json(insights(rows[0].results.map((r:any)=>JSON.parse(r.data)),rows[1].results.map((r:any)=>JSON.parse(r.data)),(await getDiscovery(env.DB)).runs,range));}
      if(path==='/api/scheduler'&&method==='GET')return json(await schedulerStatus(env));
      if(path==='/api/scheduler'&&method==='PUT')return json(await saveScheduler(env,await body(request)));
      if(path==='/api/scheduler/tick'&&method==='POST')return json(await runDueScans(env,await profile(env.DB)));
      if(path==='/api/gmail'&&method==='GET')return json(await gmailStatus(env));
      if(path==='/api/gmail'&&method==='PUT')return json(await saveGmail(env,await body(request)));
      if(path==='/api/gmail/connect'&&method==='POST'){const input=await body(request);const result=await startOAuth(env,input.authorize,owner);return new Response(JSON.stringify({url:result.url}),{headers:{'Content-Type':'application/json','Cache-Control':'no-store','Set-Cookie':oauthCookie(result.state,env.LOCAL_ONLY==='false')}});}
      if(path==='/api/gmail/disconnect'&&method==='POST')return json(await disconnect(env));
      if(path==='/api/gmail/scan'&&method==='POST')return json(await scanGmail(env,await profile(env.DB)));

      if(path==='/api/discovery'&&method==='GET') return json(await getDiscovery(env.DB));
      if(path==='/api/discovery'&&method==='PUT') return json(await saveSettings(env.DB,await body(request)));
      if(path==='/api/discovery/scan'&&method==='POST') {const input=await body(request);return json(await scanSource(env.DB,input.sourceId,await profile(env.DB)));}
      if(path==='/api/profile'&&method==='GET') return json(await profile(env.DB));
      if(path==='/api/jobs'&&method==='GET') {
        const rows=await env.DB.prepare('SELECT data FROM jobs').all<{data:string}>();return json(rows.results.map(r=>JSON.parse(r.data)));
      }
      if(path==='/api/backup'&&method==='GET') return json(await snapshot(env.DB));
      if(path==='/api/recovery'&&method==='GET') {
        const rows=await env.DB.prepare('SELECT data FROM recovery ORDER BY id').all<{data:string}>();
        if(!rows.results.length)throw new HttpError(404,'No pre-restore backup yet'); const cleaned=sanitizeExpiredBackup(JSON.parse(rows.results.map(r=>JSON.parse(r.data)).join('')));const {checksum,...payload}=cleaned;return json({...payload,checksum:await digest(payload)});
      }
      if(path==='/api/restore/preview'&&method==='POST') {
        const b=await checkBackup(await body(request));
        // Preview needs only the concurrency token. Restore still captures the
        // full recovery snapshot and checks generation in its atomic batch.
        const current=await env.DB.prepare('SELECT generation FROM meta WHERE id=1').first<{generation:number}>();
        if(!current)throw new HttpError(503,'Database generation unavailable');
        return json({jobs:b.jobs.length,events:b.events.length,exportedAt:b.exportedAt,profileVersion:b.profile.version,generation:current.generation});
      }
      if(path==='/api/restore'&&method==='POST') {
        const input=await body(request);const b=sanitizeExpiredBackup(await checkBackup(input.backup));const current=await snapshot(env.DB);
        if(input.expectedGeneration!==current.generation) throw new HttpError(409,'Data changed since preview. Preview the backup again.');
        // JSON rows are staged/validated in memory; D1 batch commits replacement atomically.
        await env.DB.batch([
          schedulerUnlocked(env.DB),unlocked(env.DB),guard(env.DB,current.generation),schedulerWrite(env.DB,{...validateScheduler(b.scheduler),heartbeat:''}),discoveryWrite(env.DB,validateDiscovery(b.discovery,b.jobs)),env.DB.prepare("DELETE FROM gmail_secrets WHERE id='pending'"),
          ...recoveryWrites(env.DB,current.backup),
          env.DB.prepare('DELETE FROM events'),env.DB.prepare('DELETE FROM jobs'),
          env.DB.prepare('INSERT OR REPLACE INTO profile VALUES (1,?)').bind(JSON.stringify(b.profile)),
          ...jsonBatches(b.jobs.map(j=>({id:j.id,revision:j.revision,urlKey:storageUrl(j),sourceKey:sourceKey(j),data:JSON.stringify(j)}))).map(chunk=>env.DB.prepare('INSERT INTO jobs SELECT json_extract(value,\'$.id\'),json_extract(value,\'$.revision\'),json_extract(value,\'$.urlKey\'),json_extract(value,\'$.sourceKey\'),json_extract(value,\'$.data\') FROM json_each(?)').bind(chunk)),
          ...jsonBatches(b.events).map(chunk=>env.DB.prepare('INSERT INTO events SELECT json_extract(value,\'$.id\'),json_extract(value,\'$.jobId\'),value FROM json_each(?)').bind(chunk)),bump(env.DB)
        ]);return json({ok:true});
      }
      const listingMatch=path.match(/^\/api\/jobs\/([a-zA-Z0-9_-]+)\/listings$/);
      if(listingMatch&&method==='GET')return json((await getDiscovery(env.DB)).listings.filter(l=>l.jobId===listingMatch[1]));
      const match=path.match(/^\/api\/jobs\/([a-zA-Z0-9_-]+)(\/history)?$/);
      if(match&&method==='GET'&&match[2]) {
        const rows=await env.DB.prepare('SELECT data FROM events WHERE job_id=? ORDER BY rowid DESC').bind(match[1]).all<{data:string}>();return json(rows.results.map(r=>JSON.parse(r.data)));
      }
      if((path==='/api/jobs'&&method==='POST')||(match&&!match[2]&&method==='PUT')) {
        const input=await body(request);const candidate=await profile(env.DB);const raw=validateJob(input);
        const previous=method==='PUT'?await getJob(env.DB,match![1]):null;
        if(previous?.reminders&&input.reminders===undefined)raw.reminders=previous.reminders;
        if(previous?.lastVerifiedDate&&input.lastVerifiedDate===undefined)raw.lastVerifiedDate=previous.lastVerifiedDate;
        if(previous?.preparation&&input.preparation===undefined)raw.preparation=previous.preparation;
        if(previous&&raw.preparation&&['title','company','description','url','requirements'].some(k=>JSON.stringify((previous as any)[k])!==JSON.stringify((raw as any)[k])))raw.preparation.verifiedDetails=false;
        if(previous&&input.revision!==previous.revision) throw new HttpError(409,'This job changed in another window. Reload before editing.');
        if(previous&&previous.status!==raw.status&&!raw.changeReason.trim()) throw new Error('Status changes require a history note');
        if(previous?.applicationDate&&!raw.applicationDate) throw new Error('Keep the recorded application date; correct it with a history note if needed');
        if(previous?.applicationDate&&previous.applicationDate!==raw.applicationDate&&!raw.changeReason.trim()) throw new Error('Application date correction requires a history note');
        if(previous?.eligibilityOverride&&raw.eligibilityOverride&&(previous.remoteScope!==raw.remoteScope||previous.remoteEvidence!==raw.remoteEvidence)&&raw.overrideReason===previous.overrideReason) throw new Error('Geographic evidence changed. Clear the override or update its justification.');
        const now=new Date().toISOString();
        const job:Job={...raw,id:previous?.id||crypto.randomUUID(),revision:(previous?.revision||0)+1,createdAt:previous?.createdAt||now,updatedAt:now,evaluation:evaluate(raw,candidate)};
        const urlKey=storageUrl(job),key=sourceKey(job);
        let duplicate=await env.DB.prepare('SELECT id FROM jobs WHERE id<>? AND (canonical_url=? OR source_key=?)').bind(job.id,urlKey,key).first<{id:string}>();
        if(!duplicate&&job.url&&(!previous||!previous.sourceUrl)){const rows=await env.DB.prepare('SELECT data FROM jobs WHERE id<>?').bind(job.id).all<{data:string}>();const found=rows.results.map(r=>JSON.parse(r.data) as Job).find(j=>canonicalUrl(j.url)===canonicalUrl(job.url)||!!j.sourceUrl&&canonicalUrl(j.sourceUrl)===canonicalUrl(job.url));if(found)duplicate={id:found.id};}
        if(duplicate) return json({error:'Duplicate vacancy: open the existing job instead.',duplicateId:duplicate.id},409);
        const changed=Object.keys(raw).filter(k=>!['revision','createdAt','updatedAt','changeReason'].includes(k)&&JSON.stringify((previous as any)?.[k])!==JSON.stringify((raw as any)[k]));
        const changes=Object.fromEntries(changed.map(k=>[k,{before:(previous as any)?.[k]??null,after:(raw as any)[k]}]));
        const event:HistoryEvent={id:crypto.randomUUID(),jobId:job.id,at:now,kind:previous?'Updated':'Created',from:previous?.status||'',to:job.status,reason:raw.changeReason||'Manual entry',changed,changes,evaluation:job.evaluation};
        const operations=previous?[
          env.DB.prepare('UPDATE jobs SET revision=?,canonical_url=?,source_key=?,data=? WHERE id=? AND revision=?').bind(job.revision,urlKey,key,JSON.stringify(job),job.id,previous.revision),
          env.DB.prepare('INSERT INTO events SELECT ?,?,? WHERE changes()=1').bind(event.id,job.id,JSON.stringify(event)),
          env.DB.prepare('UPDATE meta SET generation=generation+1 WHERE id=1 AND changes()=1')
        ]:[env.DB.prepare('INSERT INTO jobs VALUES (?,?,?,?,?)').bind(job.id,job.revision,urlKey,key,JSON.stringify(job)),env.DB.prepare('INSERT INTO events VALUES (?,?,?)').bind(event.id,job.id,JSON.stringify(event)),bump(env.DB)];
        const result=await env.DB.batch([unlocked(env.DB),...operations]);
        if(previous&&!result[1].meta.changes) throw new HttpError(409,'Concurrent edit detected. Reload before editing.');
        return json(job,previous?200:201);
      }
      if(match&&!match[2]&&method==='DELETE') {
        const input=await body(request);const j=await getJob(env.DB,match[1]);
        if(input.confirm!==j.title) throw new Error('Confirm permanent deletion by entering the exact job title');
        if(input.revision!==j.revision) throw new HttpError(409,'Job changed. Reload before deleting.');
        const result=await env.DB.batch([unlocked(env.DB),env.DB.prepare('DELETE FROM jobs WHERE id=? AND revision=?').bind(j.id,j.revision),env.DB.prepare('UPDATE meta SET generation=generation+1 WHERE id=1 AND changes()=1'),env.DB.prepare("UPDATE discovery SET data=json_set(data,'$.listings',json((SELECT COALESCE(json_group_array(json(value)),'[]') FROM json_each(discovery.data,'$.listings') WHERE json_extract(value,'$.jobId')<>?))) WHERE id=1").bind(j.id)]);
        if(!result[1].meta.changes) throw new HttpError(409,'Concurrent change. Reload before deleting.');return json({ok:true});
      }
      return json({error:'Not found'},404);
    } catch(error) {
      if(error instanceof HttpError) return json({error:error.message},error.status);
      const message=error instanceof Error?error.message:'Request failed';
      if(message.includes('UNIQUE constraint')||message.includes('CHECK constraint failed: ok'))return json({error:'Duplicate or concurrent change. Reload and try again.'},409);
      if(message.includes('D1_')||message.includes('SQLITE'))return json({error:'Local database operation failed. Check setup and retry; unsaved edits are preserved.'},500);
      return json({error:message},400);
    }
}
export default {
  async fetch(request:Request,env:Env):Promise<Response> {
    let response:Response;
    try {validateProduction(env);const owner=await authorize(request,env);response=await handle(request,env,owner);}
    catch(error){response=json({error:error instanceof AccessError?error.message:'Request failed'},error instanceof AccessError?error.status:500);}
    return secureResponse(response,env.LOCAL_ONLY!=='true');
  },
  async scheduled(_controller:ScheduledController,env:Env):Promise<void> {
    // Trusted platform event only. Disabled by default; no public HTTP authentication bypass.
    if(env.LOCAL_ONLY!=='false'||env.CRON_ENABLED!=='true')return;
    validateProduction(env);
    try{await runDueScans(env,await profile(env.DB));}catch{throw new Error('Scheduled execution failed; inspect protected scheduler status');}
  }
};
