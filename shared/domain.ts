import { categories, eligibilityClasses, emptyJob, statuses, type Job, type Profile, type Evaluation } from './model';
import {validatePreparation} from './preparation';

const aliases:Record<string,string> = {'springboot':'spring boot','react.js':'react','reactjs':'react','postgres':'postgresql','rest api':'rest apis','rest':'rest apis','python':'python/flask','flask':'python/flask','aws s3':'aws (s3)','aws ec2':'aws (ec2)','continuous integration':'ci/cd'};
export function normalizeSkill(value:string) { const s=value.trim().toLowerCase(); return aliases[s] || s; }
export function canonicalUrl(value:string) {
  if(!value) return null;
  const u=new URL(value); u.hash='';
  if(/(^|\.)linkedin\.com$/.test(u.hostname)){const id=u.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1];if(id)return `https://www.linkedin.com/jobs/view/${id}`;}
  if(/(^|\.)indeed\.[a-z.]+$/.test(u.hostname)){const id=u.searchParams.get('jk')||u.searchParams.get('vjk');if(id&&/^[a-z0-9]+$/i.test(id))return `https://www.indeed.com/viewjob?jk=${id}`;}
  for(const key of [...u.searchParams.keys()]) if(/^utm_/i.test(key)||['fbclid','gclid'].includes(key)) u.searchParams.delete(key);
  u.searchParams.sort(); u.pathname=u.pathname.replace(/\/$/,'')||'/'; return u.toString();
}
export function sourceKey(job:Job) { return job.externalId ? `${job.source.toLowerCase().trim()}|${job.company.toLowerCase().trim()}|${job.externalId.trim()}` : null; }
// Imported vacancies may share a generic application page. Their provider identity is authoritative.
export function storageUrl(job:Job) {return job.sourceUrl?null:canonicalUrl(job.url);}
export function vacancyUrl(value:string) {
  if(!value)return null;const u=new URL(value);const parts=u.pathname.split('/').filter(Boolean);const last=parts.at(-1)||'';
  const identified=[...u.searchParams.keys()].some(k=>/^(?:jk|vjk|gh_jid|job_?id|requisition_?id|req_?id|posting_?id)$/i.test(k));
  return identified||parts.length>=2&&!/^(?:apply|application|careers?|jobs?|openings?|positions?)$/i.test(last)?canonicalUrl(value):null;
}
export function evaluate(job:Omit<Job,'evaluation'>, profile:Profile):Evaluation {
  const scope=job.remoteScope;
  let eligibility:Evaluation['eligibility']='Unclear';
  if(['Restricted elsewhere','Hybrid','On-site','Relocation'].includes(scope)) eligibility='Ineligible';
  else if(job.remoteEvidence.trim()) {
    if(['Worldwide','Myanmar'].includes(scope)) eligibility='Eligible';
    if(['APAC','International contractor'].includes(scope)) eligibility='Potentially eligible';
  }
  let reason=job.remoteEvidence.trim() ? `${scope}: ${job.remoteEvidence}` : 'No explicit geographic evidence recorded. Remote alone does not establish Myanmar eligibility.';
  if(job.importReview&&(scope==='Worldwide'||job.source.startsWith('Gmail Job Alerts'))&&eligibility==='Eligible'){eligibility='Potentially eligible';reason+=job.source.startsWith('Gmail Job Alerts')?' Email alert alone cannot confirm Myanmar hiring eligibility.':' Worldwide listing is provisional until Myanmar hiring eligibility is reviewed.';}
  const explicitExclusion=/(?:except|excluding|not (?:available|open) (?:in|to))\s+(?:applicants (?:in|from)\s+)?Myanmar\b/i.test(job.remoteEvidence)||/\b(?:US|USA|United States|UK|United Kingdom|Singapore|Australia|Canada|EU)\s+(?:residents?|citizens?)\s+only\b/i.test(job.remoteEvidence);
  if(explicitExclusion){eligibility='Ineligible';reason=`Explicit geographic exclusion overrides the general scope: ${job.remoteEvidence}`;}
  if(job.eligibilityOverride) { eligibility=job.eligibilityOverride; reason=`Manual override: ${job.overrideReason}. Source assessment: ${reason}`; }
  const gaps:string[]=[]; let missing=0; let unknownMandatory=false;
  const skills=new Set(profile.skills.map(normalizeSkill));
  const breakdown:Evaluation['breakdown']=categories.filter((_,i)=>!job.notApplicable.includes(i)).map(c=>{
    const index=categories.indexOf(c); const reqs=job.requirements.filter(r=>r.category===index);
    const parts:{weight:number;value:number;detail:string}[]=[];
    for(const r of reqs) {
      const supported=r.assessment==='resume' && skills.has(normalizeSkill(r.skill));
      const partial=r.assessment==='partial' && !!r.evidence.trim();
      const knownMissing=r.assessment==='missing';
      const label=supported?'documented in resume':partial?'partial coverage':knownMissing?'confirmed missing':'not established by resume';
      if(!supported) gaps.push(`${r.skill}: ${label}${r.mandatory?' (mandatory)':''}`);
      if(r.mandatory && knownMissing) missing++;
      if(r.mandatory && !supported && !knownMissing) unknownMandatory=true;
      parts.push({weight:r.mandatory?2:1,value:supported?1:partial?.5:0,detail:`${r.skill}: ${label}${r.evidence?` — ${r.evidence}`:''}`});
    }
    if(index===4 && job.requiredYears!==null) {
      const matches=profile.years>=job.requiredYears;
      parts.push({weight:2,value:matches?1:0,detail:`${job.requiredYears}+ total years required; resume states ${profile.years}+`});
      if(!matches) { missing++; gaps.push('Total experience requirement exceeds documented experience (mandatory)'); }
    }
    return {name:c.name,weight:c.weight,fraction:parts.length?parts.reduce((s,r)=>s+r.weight*r.value,0)/parts.reduce((s,r)=>s+r.weight,0):.5,known:parts.length>0,detail:parts.map(r=>r.detail).join('; ')||'Not assessed: neutral placeholder, not evidence of a match.'};
  });
  const assessed=breakdown.some(b=>b.known);
  const technical=assessed?Math.round(100*breakdown.reduce((s,b)=>s+b.weight*b.fraction,0)/breakdown.reduce((s,b)=>s+b.weight,0)):null;
  const salary=job.salaryMax??job.salaryMin;
  const comparable=salary!==null && job.currency==='SGD' && ['Monthly','Yearly'].includes(job.salaryPeriod);
  const monthly=salary===null?null:job.salaryPeriod==='Yearly'?salary/12:salary;
  breakdown.push({name:'Salary',weight:10,fraction:comparable?(monthly!>=3000?1:0):.5,known:comparable,detail:comparable?`SGD ${Math.round(monthly!)} monthly upper/available amount; demo preference is SGD 3,000/month, negotiable.`:'Unknown or incomparable salary. No currency conversion assumed.'});
  const employmentKnown=job.employment!=='Unknown';
  breakdown.push({name:'Employment',weight:5,fraction:employmentKnown?(['Full-time','Permanent','Contract'].includes(job.employment)?1:0):.5,known:employmentKnown,detail:job.employment});
  const weight=breakdown.reduce((s,b)=>s+b.weight,0);
  const penalty=Math.min(missing*5,20);
  const score=assessed?Math.max(0,Math.round(100*breakdown.reduce((s,b)=>s+b.weight*b.fraction,0)/weight-penalty)):null;
  if(penalty) gaps.push(`Additional mandatory-gap penalty: ${penalty} points`);
  const coverage=Math.round(100*breakdown.filter(b=>b.known).reduce((s,b)=>s+b.weight,0)/weight);
  return {technical,score,coverage,eligibility,reason,gaps,breakdown,highPriority:!job.importReview&&!job.duplicateReview&&eligibility==='Eligible'&&(score??0)>=80&&(technical??0)>=75&&coverage>=70&&!missing&&!unknownMandatory,rulesVersion:'1.1',profileVersion:profile.version};
}

export function validateProfile(p:unknown):Profile {
  if(!p||typeof p!=='object') throw new Error('Candidate profile required');
  const v=p as Profile;
  if(typeof v.version!=='string'||typeof v.source!=='string'||!Number.isFinite(v.years)||v.years<0||!Number.isFinite(v.remoteYears)||!Array.isArray(v.skills)||v.skills.length>200||v.skills.some(s=>typeof s!=='string'||s.length>100)||!Array.isArray(v.resumes)||v.resumes.some(r=>typeof r.label!=='string'||typeof r.filename!=='string'||typeof r.sha256!=='string')) throw new Error('Invalid candidate profile');
  if(v.name!==undefined&&(typeof v.name!=='string'||v.name.length>200))throw new Error('Invalid profile name');
  if(v.achievements!==undefined&&(!Array.isArray(v.achievements)||v.achievements.length>30||v.achievements.some(a=>!a||typeof a.text!=='string'||!a.text.trim()||a.text.length>2000||typeof a.source!=='string'||!a.source.trim()||a.source.length>2000||!Array.isArray(a.skills)||a.skills.some(s=>typeof s!=='string'||!v.skills.includes(s)))))throw new Error('Invalid source-backed achievements');
  return {...(v.name?{name:v.name}:{}),...(v.achievements?{achievements:v.achievements}:{}),version:v.version,source:v.source,years:v.years,remoteYears:v.remoteYears,skills:v.skills,resumes:v.resumes};
}
export function validateJob(input:unknown):Omit<Job,'evaluation'> {
  if(!input||typeof input!=='object'||Array.isArray(input)) throw new Error('Job must be an object');
  const base=emptyJob(); const data=input as Record<string,unknown>;
  if(data.lastVerifiedDate!==undefined){if(typeof data.lastVerifiedDate!=='string'||data.lastVerifiedDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(data.lastVerifiedDate)||isNaN(Date.parse(data.lastVerifiedDate))||new Date(data.lastVerifiedDate).toISOString().slice(0,10)!==data.lastVerifiedDate))throw new Error('Invalid verification date');base.lastVerifiedDate=data.lastVerifiedDate;}
  if(data.reminders!==undefined){const r=data.reminders as Job['reminders'];if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length>300||Object.entries(r).some(([k,v])=>k.length>200||!v||!['completed','dismissed','rescheduled'].includes(v.state)||typeof v.at!=='string'||isNaN(Date.parse(v.at))||typeof v.date!=='string'||v.date&&(!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||isNaN(Date.parse(v.date))||new Date(v.date).toISOString().slice(0,10)!==v.date)||v.state==='rescheduled'&&!v.date))throw new Error('Invalid reminder state');base.reminders=r;}
  if(data.preparation!==undefined)base.preparation=validatePreparation(data.preparation);
  for(const key of Object.keys(base) as (keyof typeof base)[]) if(data[key]!==undefined) (base as any)[key]=data[key];
  for(const [key,value] of Object.entries(emptyJob())) {
    if(typeof value==='string' && (typeof (base as any)[key]!=='string'||(base as any)[key].length>(['description','notes','remoteEvidence'].includes(key)?20000:2000))) throw new Error(`Invalid ${key}`);
    if(typeof value==='boolean' && typeof (base as any)[key]!=='boolean') throw new Error(`Invalid ${key}`);
  }
  for(const key of ['title','company','description','source'] as const) { base[key]=base[key].trim(); if(!base[key]) throw new Error(`${key} is required`); }
  if(!statuses.includes(base.status)) throw new Error('Invalid application status');
  if(!['Worldwide','Myanmar','APAC','International contractor','Remote unspecified','Restricted elsewhere','Hybrid','On-site','Relocation','Conflicting evidence'].includes(base.remoteScope)) throw new Error('Invalid remote scope');
  if(base.eligibilityOverride && (!eligibilityClasses.includes(base.eligibilityOverride)||!base.overrideReason.trim())) throw new Error('Eligibility override requires a valid class and reason');
  if(!['Full-time','Permanent','Contract','Part-time','Internship','Unknown'].includes(base.employment)) throw new Error('Invalid employment type');
  if(!['Monthly','Yearly','Hourly','Unknown'].includes(base.salaryPeriod)||!/^[A-Z]{3}$/.test(base.currency)) throw new Error('Invalid salary currency or period');
  for(const k of ['salaryMin','salaryMax','requiredYears'] as const) if(base[k]!==null && (typeof base[k]!=='number'||!Number.isFinite(base[k])||base[k]!<0||base[k]!>1e10)) throw new Error(`Invalid ${k}`);
  if(base.salaryMin!==null&&base.salaryMax!==null&&base.salaryMin>base.salaryMax) throw new Error('Salary minimum exceeds maximum');
  for(const key of ['url','sourceUrl','recruiterLinkedin','careerUrl','contactSource'] as const) if(base[key]) { let u:URL; try {u=new URL(base[key]);}catch {throw new Error(`Invalid ${key}`);} if(!['http:','https:'].includes(u.protocol)||u.username||u.password) throw new Error(`${key} must be an HTTP(S) URL without credentials`); }
  for(const key of ['recruiterEmail','recruitmentEmail'] as const) if(base[key]&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(base[key])) throw new Error(`Invalid ${key}`);
  for(const key of ['postedDate','applicationDate','emailSentDate','followUpDate'] as const) if(base[key] && (!/^\d{4}-\d{2}-\d{2}$/.test(base[key])||isNaN(Date.parse(base[key]))||new Date(base[key]).toISOString().slice(0,10)!==base[key])) throw new Error(`Invalid ${key}`);
  for(const key of ['sourceUpdatedAt','sourceExpiresAt','sourceRemovedAt'] as const) if(base[key]&&isNaN(Date.parse(base[key])))throw new Error(`Invalid ${key}`);
  if(base.status==='Applied'&&!base.applicationDate) throw new Error('Record the actual application date before marking Applied');
  if(base.status==='Recruiter Contacted'&&!base.emailSentDate) throw new Error('Record the actual contact date');
  if(!['unavailable','unverified','publicly listed','verified'].includes(base.contactStatus)) throw new Error('Invalid contact verification status');
  if(['publicly listed','verified'].includes(base.contactStatus)&&(!base.contactSource||!base.contactEvidence.trim())) throw new Error('Public/verified contact requires a source and evidence');
  if(!Array.isArray(base.requirements)||base.requirements.length>100||base.requirements.some(r=>!r||typeof r.skill!=='string'||!r.skill.trim()||r.skill.length>100||!Number.isInteger(r.category)||r.category<0||r.category>5||typeof r.mandatory!=='boolean'||!['resume','missing','unknown','partial'].includes(r.assessment)||typeof r.evidence!=='string'||r.evidence.length>2000||(r.assessment==='partial'&&!r.evidence.trim()))) throw new Error('Invalid skill requirements or missing partial-match evidence');
  if(!Array.isArray(base.notApplicable)||base.notApplicable.some(i=>!Number.isInteger(i)||i<0||i>5)||base.notApplicable.some(i=>base.requirements.some(r=>r.category===i)||(i===4&&base.requiredYears!==null))) throw new Error('A category with requirements cannot be not applicable');
  if(!Array.isArray(base.interviews)||base.interviews.length>50||base.interviews.some(i=>{try {new Intl.DateTimeFormat('en',{timeZone:i.timezone});return typeof i.at!=='string'||!i.at.endsWith('Z')||isNaN(Date.parse(i.at))||typeof i.notes!=='string'||i.notes.length>2000;}catch{return true;}})) throw new Error('Interview requires UTC time and valid IANA timezone');
  return base;
}
