import {type Job,type Profile,type Backup} from '../shared/model';
import {evaluate} from '../shared/domain';
// Source listing content expires independently of the candidate's application record.
const sourceFields=['description','requirements','remoteEvidence','sourceUpdatedAt'];
function expired(job:Job){return job.source==='Himalayas'&&!!job.sourceExpiresAt&&Date.parse(job.sourceExpiresAt)<=Date.now();}
function tombstone(job:Job,profile:Profile):Job {
  if(job.sourceRemovedAt)return job;
  const clean={...job,description:'Expired source listing removed. Your application history and personal notes are retained.',requirements:[],remoteEvidence:'Source listing expired; confirm any future vacancy directly.',remoteScope:'Remote unspecified' as const,sourceUpdatedAt:'',sourceRemovedAt:new Date().toISOString(),vacancyClosed:true,importReview:true,revision:job.revision+1,updatedAt:new Date().toISOString()};
  return {...clean,evaluation:evaluate(clean,profile)};
}
function cleanEvent(event:any){const e=structuredClone(event);if(e.evaluation){e.evaluation.reason='Source evidence removed after listing expiry.';e.evaluation.gaps=[];for(const b of e.evaluation.breakdown)b.detail='Source evidence removed after listing expiry.';}for(const field of sourceFields){if(e.changes?.[field])e.changes[field]={before:'Source evidence removed after listing expiry.',after:'Source evidence removed after listing expiry.'};}return e;}
export function sanitizeExpiredBackup(backup:Backup):Backup {
  const ids=new Set(backup.jobs.filter(expired).map(j=>j.id));if(!ids.size)return backup;
  return {...backup,jobs:backup.jobs.map(j=>ids.has(j.id)?tombstone(j,backup.profile):j),events:backup.events.map(e=>ids.has(e.jobId)?cleanEvent(e):e)};
}
export async function expireListings(db:D1Database) {
  const rows=await db.prepare("SELECT data FROM jobs WHERE json_extract(data,'$.source')='Himalayas' AND COALESCE(json_extract(data,'$.sourceRemovedAt'),'')='' AND json_extract(data,'$.sourceExpiresAt')<>''").all<{data:string}>();
  const jobs=rows.results.map(r=>JSON.parse(r.data) as Job).filter(expired);if(!jobs.length)return;
  const p=await db.prepare('SELECT data FROM profile WHERE id=1').first<string>('data');if(!p)return;const profile=JSON.parse(p);const writes:D1PreparedStatement[]=[];
  for(const job of jobs){const clean=tombstone(job,profile);writes.push(db.prepare('INSERT OR REPLACE INTO guard SELECT 1, CASE WHEN revision=? THEN 1 ELSE 0 END FROM jobs WHERE id=?').bind(job.revision,job.id),db.prepare('UPDATE jobs SET data=?,revision=? WHERE id=?').bind(JSON.stringify(clean),clean.revision,job.id));
    const events=await db.prepare('SELECT data FROM events WHERE job_id=?').bind(job.id).all<{data:string}>();for(const row of events.results){const e=cleanEvent(JSON.parse(row.data));writes.push(db.prepare('UPDATE events SET data=? WHERE id=?').bind(JSON.stringify(e),e.id));}
    const event={id:crypto.randomUUID(),jobId:job.id,at:clean.updatedAt,kind:'Source expired',from:job.status,to:job.status,reason:'Himalayas expiry reached; removed source content and retained manual tracking.',changed:['sourceRemovedAt','vacancyClosed'],evaluation:clean.evaluation};writes.push(db.prepare('INSERT INTO events VALUES (?,?,?)').bind(event.id,job.id,JSON.stringify(event)));
  }
  await db.batch([...writes,db.prepare('UPDATE meta SET generation=generation+1 WHERE id=1')]);
}
