import {discoveryExclusion,workRestriction,exclusionReasons} from '../shared/discovery-policy';
import {validateGmail} from '../shared/gmail';
import {defaultDiscovery,validateSettings,providerNames,sourceInterval,type Discovery,type Source,type Scan} from '../shared/discovery';
import {canonicalUrl,evaluate,normalizeSkill,sourceKey,validateJob,storageUrl,vacancyUrl} from '../shared/domain';
import {emptyJob,type Job,type Profile,type HistoryEvent} from '../shared/model';
import {loadSource,SourceError,type Vacancy} from './sources';

export async function getDiscovery(db:D1Database):Promise<Discovery> {const row=await db.prepare('SELECT data FROM discovery WHERE id=1').first<{data:string}>();const state:Discovery=row?JSON.parse(row.data):defaultDiscovery();for(const s of state.sources)if(s.provider==='wwr')s.enabled=false;return state;}
export function discoveryWrite(db:D1Database,state:Discovery){const text=JSON.stringify(state);if(new TextEncoder().encode(text).length>1_500_000)throw new Error('Source registry reached its 1.5 MB local limit; export a backup and reduce retained jobs');return db.prepare('INSERT OR REPLACE INTO discovery VALUES (1,?)').bind(text);}
export function validateDiscovery(value:Discovery|undefined,jobs:Job[]):Discovery {
  if(!value)return defaultDiscovery();validateSettings(value);if(value.gmail)validateGmail(value.gmail);
  if(value.version!==1||!Array.isArray(value.runs)||value.runs.length>100||!Array.isArray(value.listings)||value.listings.length>30000)throw new Error('Invalid discovery backup');
  for(const r of value.runs)if(r.excluded&&(typeof r.excluded!=='object'||Object.entries(r.excluded).some(([k,v])=>!exclusionReasons.includes(k as any)||!Number.isInteger(v)||v!<0)))throw new Error('Invalid exclusion counts');
  const ids=new Set(jobs.map(j=>j.id));const keys=new Set<string>();
  for(const s of value.sources)for(const date of [s.lastSuccess,s.nextScan])if(typeof date!=='string'||date&&isNaN(Date.parse(date)))throw new Error('Invalid source dates');
  for(const r of value.runs)if(!r||!['success','partial','failed'].includes(r.status)||['id','sourceId','name','startedAt','finishedAt','error'].some(k=>typeof (r as any)[k]!=='string')||['imported','duplicates','possibleDuplicates','filtered','failedRequests'].some(k=>!Number.isInteger((r as any)[k])||(r as any)[k]<0))throw new Error('Invalid scan history');
  for(const r of value.runs)for(const k of ['retrieved','relevant'] as const)if(r[k]!==undefined&&(!Number.isInteger(r[k])||r[k]!<0))throw new Error('Invalid scan counts');
  for(const l of value.listings){if(!l||typeof l.key!=='string'||l.key.length>3000||keys.has(l.key)||!ids.has(l.jobId)||typeof l.lastSeen!=='string'||isNaN(Date.parse(l.lastSeen)))throw new Error('Invalid source identity');for(const u of [l.sourceUrl,l.applicationUrl])if(u&&(!/^https:\/\//.test(u)||!canonicalUrl(u)))throw new Error('Invalid listing URL');keys.add(l.key);}
  return value;
}
export const unlocked=(db:D1Database)=>db.prepare('INSERT OR REPLACE INTO guard SELECT 1, CASE WHEN NOT EXISTS (SELECT 1 FROM scan_lock WHERE expires>?) THEN 1 ELSE 0 END').bind(Date.now());
export async function saveSettings(db:D1Database,input:unknown) {
  const generation=await db.prepare('SELECT generation FROM meta WHERE id=1').first<number>('generation');
  const settings=validateSettings(input),previous=await getDiscovery(db);
  settings.sources=settings.sources.filter(s=>s.provider!=='gmail').concat(previous.sources.filter(s=>s.provider==='gmail')); 
  // Preserve cooldown by endpoint, even when the user renames a configured source.
  settings.sources=settings.sources.map(s=>{const old=previous.sources.find(p=>p.provider===s.provider&&p.board===s.board&&p.region===s.region);return {...s,lastSuccess:old?.lastSuccess||'',nextScan:old?.nextScan||''};});
  const state={...previous,...settings};await db.batch([unlocked(db),db.prepare('INSERT OR REPLACE INTO guard SELECT 1,CASE WHEN generation=? THEN 1 ELSE 0 END FROM meta WHERE id=1').bind(generation),discoveryWrite(db,state),db.prepare('UPDATE meta SET generation=generation+1 WHERE id=1')]);return state;
}
export function classify(v:Vacancy):Pick<Job,'remoteScope'|'remoteEvidence'> {
  const region=v.location.trim().replace(/\bhome[ -]based\s*[-–]?\s*/gi,'').replace(/\s*·\s*remote$/i,'');const evidence=`Source location: ${v.location||'unspecified'}. ${v.countries?`Allowed countries: ${v.countries.join(', ')||'unrestricted'}. `:''}${v.timezones?.length?`Allowed UTC offsets: ${v.timezones.join(', ')}. `:''}`;
  const text=v.description;
  const restriction=workRestriction(region+' ' +text);if(restriction)return {remoteScope:restriction==='Onsite'?'On-site':restriction==='Relocation required'?'Relocation':restriction==='Myanmar excluded'?'Restricted elsewhere':'Hybrid',remoteEvidence:evidence+restriction};
  if(/\bhybrid\b/i.test(region)||/\b(?:hybrid (?:role|position|schedule)|\d days (?:per week |a week )?in (?:the )?office)\b/i.test(text))return {remoteScope:'Hybrid',remoteEvidence:evidence+' Hybrid attendance requirement.'};
  if(!v.remote&&/\bon[ -]?site\b/i.test(region))return {remoteScope:'On-site',remoteEvidence:evidence};
  if(/(?:except|excluding|not (?:available|open) (?:in|to))\s+(?:applicants (?:in|from)\s+)?(?:Myanmar|Burma)/i.test(region+' '+text))return {remoteScope:'Restricted elsewhere',remoteEvidence:evidence+' Explicit Myanmar exclusion in listing.'};
  if(v.timezones?.length&&!v.timezones.includes(6.5))return {remoteScope:'Conflicting evidence',remoteEvidence:evidence+' Myanmar UTC+6:30 is not listed; confirm timezone requirements.'};
  const restrictive=text.match(/\b(?:must|only|need to|required to)\s+(?:be\s+)?(?:based|reside|located|live|authorized to work)\s+(?:in\s+)?(?:the\s+)?(United States|USA|US|Canada|United Kingdom|UK|Europe|EU|Australia|Singapore)\b/i);
  if(restrictive)return {remoteScope:'Restricted elsewhere',remoteEvidence:evidence+restrictive[0]};
  if(v.countries?.length)return {remoteScope:v.remote&&v.countries.some(c=>/^(myanmar|burma|mm)$/i.test(c))?'Myanmar':'Restricted elsewhere',remoteEvidence:evidence};
  if(/\b(?:must|only|need to|required to)\s+(?:be\s+)?(?:based|reside|located|live|authorized to work)\b/i.test(text))return {remoteScope:'Conflicting evidence',remoteEvidence:evidence+' Residency/work-authorization requirement in description; confirm eligibility.'};
  const broadRegion=/(?:^|[;·])\s*(?:APAC|Asia[ -]Pacific|Asia|Worldwide|Global)\s*(?:$|[;·])/i.test(region);
  if(!broadRegion&&!/\b(?:Myanmar|Burma)\b/i.test(region)&&/\b(?:Americas|China|Malaysia|Kuala Lumpur|Petaling Jaya|Thailand|Bangkok|USA?|United States|Canada|UK|United Kingdom|Europe|EMEA|EU|Australia|Singapore|Germany|India|Japan|Philippines|Ireland|Spain|Belgium|Poland|Greece|Italy|South Korea|Costa Rica|Netherlands|France|Indonesia|Mexico|Norway|Switzerland|Romania|Portugal|Hungary|Brazil|Austria|Israel|Denmark)\b/i.test(region))return {remoteScope:'Restricted elsewhere',remoteEvidence:evidence+' Listed hiring geography does not include Myanmar.'};
  if(!v.remote)return {remoteScope:'Remote unspecified',remoteEvidence:evidence+' Fully remote work is not established.'};
  if(/^(?:anywhere (?:in the world)?|worldwide|global|(?:fully )?remote[ ,/-]+worldwide)\s*$/i.test(region)||v.countries?.length===0)return {remoteScope:'Worldwide',remoteEvidence:evidence};
  if(/^(?:Myanmar|Burma|Remote[ ,/-]+Myanmar)$/i.test(region))return {remoteScope:'Myanmar',remoteEvidence:evidence};
  if(/(?:^|[;·])\s*(?:APAC|Asia[ -]Pacific|Asia)(?:\s+Remote)?\s*(?:$|[;·])/i.test(region))return {remoteScope:'APAC',remoteEvidence:evidence};
  if(region&&!/^(?:remote|unspecified|anywhere)$/i.test(region)&&/\b(?:only|USA?|United States|Canada|UK|United Kingdom|Europe|EMEA|EU|Australia|Singapore|Germany|India|Japan|Philippines)\b/i.test(region))return {remoteScope:'Restricted elsewhere',remoteEvidence:evidence};
  return {remoteScope:'Remote unspecified',remoteEvidence:evidence+' Confirm Myanmar eligibility with the employer.'};
}
const skillRules:[string,number,RegExp][]=[['Go/Golang',2,/\bGolang\b|\bGo\b/],['Rust',2,/\bRust\b/],['Node.js',2,/\bnode(?:\.js|js)\b/i],['Java',0,/\bjava\b/i],['Spring Boot',0,/\bspring\s*boot\b/i],['Angular',1,/\bangular\b/i],['AngularJS',1,/\bangularjs\b/i],['REST APIs',2,/\bREST(?:ful)?\b|\brest(?:ful)?\s+(?:apis?|services?|endpoints?)\b/],['PostgreSQL',3,/\bpostgre(?:s|sql)\b/i],['MySQL',3,/\bmysql\b/i],['Redis',3,/\bredis\b/i],['MongoDB',3,/\bmongodb\b/i],['CI/CD',5,/\bCI\s*\/\s*CD\b/i],['Jenkins',5,/\bjenkins\b/i],['Docker',5,/\bdocker\b/i],['Kubernetes',5,/\bkubernetes\b/i],['React',1,/\breact(?:js|\.js)?\b/i],['Python/Flask',2,/\b(?:python|flask)\b/i]];
export function importJob(v:Vacancy,s:Source,profile:Profile,now:string):Job {
  const skills=new Set(profile.skills.map(normalizeSkill));const sentences=(v.title+'. '+v.description).split(/[.!?;\n]/);
  const requirements=skillRules.flatMap(([skill,category,re])=>{const sentence=sentences.find(line=>re.test(line)&&!/(?:not required|no (?:experience|knowledge).*required|do not use)/i.test(line));return sentence?[{skill,category,mandatory:false,assessment:skills.has(normalizeSkill(skill))?'resume' as const:'unknown' as const,evidence:'Automatically extracted mention; verify requirement and seniority: '+sentence.trim().slice(0,1500)}]:[];});
  const raw=validateJob({...emptyJob(),title:v.title.slice(0,2000),company:v.company.slice(0,2000),description:(v.description+(v.salaryText?'\nSource salary (unconverted): '+v.salaryText:'')).slice(0,20000),location:v.location.slice(0,2000),market:v.location.slice(0,2000)||'Unknown',url:v.applicationUrl,sourceUrl:v.sourceUrl,source:`${providerNames[s.provider]}${s.board?' / '+s.board:''}${s.region==='eu'?' (EU)':''}`,externalId:v.id.slice(0,2000),postedDate:v.postedDate,sourceUpdatedAt:v.updatedAt||'',sourceExpiresAt:v.expiresAt||'',createdAt:now,updatedAt:now,importReview:true,...classify(v),requirements,employment:/^full[ -]?time$/i.test(v.employment)?'Full-time':/^contract/i.test(v.employment)?'Contract':'Unknown',changeReason:'Imported from a public job feed; automatic extraction requires review'});
  if(v.email?.salary){raw.salaryMin=v.email.salary.min;raw.salaryMax=v.email.salary.max;raw.currency=v.email.salary.currency;raw.salaryPeriod=v.email.salary.period;}
  const evaluation=evaluate(raw,profile);evaluation.highPriority=false;
  if(v.email){raw.source+=' / '+v.email.platform;raw.description=('Email-derived alert; job page not verified. Incomplete content requires review.\n'+raw.description).slice(0,20000);raw.remoteEvidence='Email-derived, unverified: '+raw.remoteEvidence;raw.recruiterName=v.email.recruiterName||'';raw.recruiterEmail=v.email.recruiterEmail||'';raw.contactStatus=raw.recruiterName||raw.recruiterEmail?'unverified':'unavailable';raw.contactSource=raw.recruiterName||raw.recruiterEmail?v.email.messageUrl:'';raw.contactEvidence=raw.recruiterName||raw.recruiterEmail?'Explicitly provided in job alert; not independently verified':'';if(evaluation.eligibility==='Eligible'){evaluation.eligibility='Potentially eligible';evaluation.reason='Email alert alone cannot confirm Myanmar eligibility.';} }
  return {...raw,id:crypto.randomUUID(),revision:1,evaluation};
}
export const normalizedName=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const keywordMatch=(text:string,keyword:string)=>new RegExp('(?:^|[^a-z0-9])'+keyword.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:$|[^a-z0-9])','i').test(text);
export function relevant(v:Vacancy,keywords:string[],markets:string[]) {
  if(!/software|engineer|developer|programmer|RPA|UiPath|back[ -]?end|full[ -]?stack|\bjava\b|spring boot/i.test(v.title)||/\b(?:manager|director|head of|graduate|intern|internship|junior|sales|account executive|QA|quality assurance)\b|\btest(?:ing)? engineer\b/i.test(v.title))return false;
  if(!v.remote||['Hybrid','On-site','Relocation','Restricted elsewhere'].includes(classify(v).remoteScope))return false;
  if(!keywords.some(k=>keywordMatch(v.title+' '+v.description,k)))return false;
  const scope=classify(v).remoteScope;
  // Selected markets never override an explicit Myanmar exclusion.
  if(scope==='Restricted elsewhere')return false;
  return true;
}
export async function scanSource(db:D1Database,sourceId:string,profile:Profile,fetcher:typeof fetch=fetch,override?:{load:()=>Promise<import('./sources').Feed>;commit:(state:Discovery,run:Scan)=>void},schedulerToken=''):Promise<Scan> {
  const token=crypto.randomUUID();const acquired=await db.prepare('INSERT INTO scan_lock SELECT 1,?,? WHERE NOT EXISTS(SELECT 1 FROM scheduler_lock WHERE expires>? AND token<>?) ON CONFLICT(id) DO UPDATE SET token=excluded.token,expires=excluded.expires WHERE scan_lock.expires<? RETURNING token').bind(token,Date.now()+600000,Date.now(),schedulerToken,Date.now()).first();
  if(!acquired)throw new Error('Another scan is running. Retry after it finishes.');
  try {
    const state=await getDiscovery(db);const s=state.sources.find(s=>s.id===sourceId);if(s?.provider==='wwr')throw new Error('WWR excluded from automatic discovery');if(!s?.enabled)throw new Error('Source missing or disabled');if(s.provider==='gmail'&&!override)throw new Error('Use Scan Gmail Now');if(s.nextScan&&Date.parse(s.nextScan)>Date.now())throw new Error(`Source cooldown until ${s.nextScan}`);
    const generation=await db.prepare('SELECT generation FROM meta WHERE id=1').first<number>('generation');
    const now=new Date().toISOString();const run:Scan={id:crypto.randomUUID(),sourceId:s.id,name:providerNames[s.provider]+(s.board?' / '+s.board:''),startedAt:now,finishedAt:'',status:'success',imported:0,duplicates:0,possibleDuplicates:0,filtered:0,failedRequests:0,error:''};
    const writes:D1PreparedStatement[]=[];
    const rows=await db.prepare('SELECT data FROM jobs').all<{data:string}>();const jobs:Job[]=rows.results.map(r=>JSON.parse(r.data));const liveIds=new Set(jobs.map(j=>j.id));state.listings=state.listings.filter(l=>liveIds.has(l.jobId));
    let cooldown=sourceInterval(s.provider);
    try {
      const feed=await (override?override.load():loadSource(s,fetcher,state.keywords));run.retrieved=feed.jobs.length;run.relevant=0;run.failedRequests=feed.failedRequests||0;if(feed.partial){run.status='partial';run.error=s.provider==='gmail'?'More labeled emails remain or some alerts could not be parsed. See Gmail scan history.':'Safety page/item limit reached; scan is incomplete. Narrow sources or keywords.';}
      for(const v of feed.jobs){
        if(!v.id||!v.title||!v.company||!v.description||!v.sourceUrl||!v.applicationUrl)throw new SourceError('Source returned an incomplete job; no jobs imported from this response');
        const exclusion=discoveryExclusion({source:providerNames[s.provider],sourceUrl:v.sourceUrl,url:v.applicationUrl,...classify(v),description:v.description,location:v.location,postedDate:v.postedDate,sourceExpiresAt:v.expiresAt});
        if(exclusion){run.excluded??={};run.excluded[exclusion]=(run.excluded[exclusion]||0)+1;}
        const matches=(!exclusion||exclusion==='Unknown Posted Date')&&relevant(v,state.keywords,state.markets);if(matches&&!exclusion)run.relevant!++;
        const key=`${s.provider}|${s.region}|${s.board}|${v.id}`;
        const known=state.listings.find(l=>l.key===key);
        const urls=[vacancyUrl(v.sourceUrl),vacancyUrl(v.applicationUrl)].filter(Boolean);
        const differentIdentity=(j:Job)=>state.listings.some(l=>l.jobId===j.id&&l.key.startsWith(`${s.provider}|${s.region}|${s.board}|`)&&l.key!==key);
        const existing=known?jobs.find(j=>j.id===known.jobId):jobs.find(j=>!differentIdentity(j)&&(urls.includes(canonicalUrl(j.url))||!!j.sourceUrl&&urls.includes(canonicalUrl(j.sourceUrl))||state.listings.some(l=>l.jobId===j.id&&(urls.includes(canonicalUrl(l.sourceUrl))||urls.includes(canonicalUrl(l.applicationUrl))))));
        if(existing){
          run.duplicates++;const assessed=classify(v);const evidence=JSON.stringify(assessed);
          if(known)known.lastSeen=now;
          const changedEvidence=known?!!known.evidence&&known.evidence!==evidence:existing.remoteScope!==assessed.remoteScope;
          if(changedEvidence&&!v.email){
            const changed={...existing,revision:existing.revision+1,updatedAt:now,importReview:true,remoteScope:'Conflicting evidence' as const,remoteEvidence:`New source evidence requires review: ${assessed.remoteEvidence}`.slice(0,20000),eligibilityOverride:'' as const,overrideReason:''};
            changed.evaluation=evaluate(changed,profile);
            writes.push(db.prepare('UPDATE jobs SET data=?,revision=? WHERE id=?').bind(JSON.stringify(changed),changed.revision,changed.id));
            const event:HistoryEvent={id:crypto.randomUUID(),jobId:changed.id,at:now,kind:'Source evidence changed',from:existing.status,to:existing.status,reason:'Geographic evidence changed or sources disagree; previous manual override cleared for review. Application fields preserved.',changed:['remoteScope','remoteEvidence','eligibilityOverride'],evaluation:changed.evaluation};
            writes.push(db.prepare('INSERT INTO events VALUES (?,?,?)').bind(event.id,changed.id,JSON.stringify(event)));Object.assign(existing,changed);
          }
          if(s.provider==='himalayas'&&v.expiresAt&&v.expiresAt!==existing.sourceExpiresAt){
            existing.sourceExpiresAt=v.expiresAt;existing.revision++;existing.updatedAt=now;
            writes.push(db.prepare('UPDATE jobs SET data=?,revision=? WHERE id=?').bind(JSON.stringify(existing),existing.revision,existing.id));
          }
          if(known)known.evidence=evidence;else state.listings.push({key,jobId:existing.id,sourceUrl:v.sourceUrl,applicationUrl:v.applicationUrl,lastSeen:now,evidence});continue;
        }
        if(!matches){run.filtered++;continue;}
        if(jobs.length>=10000||state.listings.length>=30000)throw new SourceError('Workspace capacity reached; export and archive externally before importing more');
        const job=importJob(v,s,profile,now);
        const possible=jobs.filter(j=>normalizedName(j.company)===normalizedName(job.company)&&normalizedName(j.title)===normalizedName(job.title));
        if(possible.length){job.duplicateReview='Possible duplicate of '+possible.slice(0,10).map(j=>j.id).join(', ')+(possible.length>10?` and ${possible.length-10} more`:'')+'. Same company/title is not proof: compare requisition, location and original URLs. Records kept separate.';run.possibleDuplicates++;}
        const event:HistoryEvent={id:crypto.randomUUID(),jobId:job.id,at:now,kind:'Discovered',from:'',to:'Discovered',reason:job.changeReason,changed:['source','externalId'],evaluation:job.evaluation};
        writes.push(db.prepare('INSERT INTO jobs VALUES (?,?,?,?,?)').bind(job.id,job.revision,storageUrl(job),sourceKey(job),JSON.stringify(job)),db.prepare('INSERT INTO events VALUES (?,?,?)').bind(event.id,job.id,JSON.stringify(event)));
        state.listings.push({key,jobId:job.id,sourceUrl:v.sourceUrl,applicationUrl:v.applicationUrl,lastSeen:now,evidence:JSON.stringify(classify(v))});jobs.push(job);run.imported++;
      }
      discoveryWrite(db,state); // Check D1 value capacity before committing any imported records.
      if(run.status==='success')s.lastSuccess=now;
    } catch(error){writes.length=0;run.imported=0;run.duplicates=0;run.possibleDuplicates=0;run.status='failed';run.failedRequests+=error instanceof SourceError?error.failedRequests:0;run.error=error instanceof Error?error.message:'Source failed';cooldown=Math.max(sourceInterval(s.provider),error instanceof SourceError?error.retryAfter:3600);state.listings=(await getDiscovery(db)).listings.filter(l=>liveIds.has(l.jobId));}
    if(s.provider!=='gmail'&&run.status==='failed'&&run.failedRequests>0){const previous=state.runs.filter(r=>r.sourceId===s.id).slice(0,2);if(previous.length===2&&previous.every(r=>r.status==='failed')){s.enabled=false;s.pauseReason=('Paused after 3 consecutive failed scans. '+run.error).slice(0,500);}}
    override?.commit(state,run);
    s.nextScan=new Date(Math.min(Date.now()+cooldown*1000,8.64e15)).toISOString();run.finishedAt=new Date().toISOString();state.runs=[run,...state.runs].slice(0,100);
    await db.batch([db.prepare('INSERT OR REPLACE INTO guard SELECT 1,CASE WHEN generation=? AND EXISTS(SELECT 1 FROM scan_lock WHERE token=?) THEN 1 ELSE 0 END FROM meta WHERE id=1').bind(generation,token),...writes,discoveryWrite(db,state),db.prepare('UPDATE meta SET generation=generation+1 WHERE id=1')]);return run;
  }finally{await db.prepare('DELETE FROM scan_lock WHERE token=?').bind(token).run();}
}
