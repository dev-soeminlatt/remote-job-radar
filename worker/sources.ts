import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {type Source} from '../shared/discovery';
export interface Vacancy {salaryText?:string;email?:{salary?:{min:number;max:number|null;currency:string;period:string};platform:string;messageUrl:string;recruiterName?:string;recruiterEmail?:string};id:string;title:string;company:string;description:string;location:string;sourceUrl:string;applicationUrl:string;postedDate:string;updatedAt?:string;employment:string;remote:boolean;countries?:string[];timezones?:number[];expiresAt?:string;}
export interface Feed {jobs:Vacancy[];partial:boolean;failedRequests?:number;}
export class SourceError extends Error {failedRequests=0;constructor(message:string,public retryAfter=3600){super(message);}}
export function plain(value:unknown):string {if(value!==null&&typeof value==='object')return '';return String(value??'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();}
export function safeUrl(value:unknown):string {try{const u=new URL(String(value));return u.protocol==='https:'&&!u.username&&!u.password?String(value):'';}catch{return '';}}
export function date(value:unknown):string {if(!value)return '';const d=new Date(typeof value==='number'?value*1000:String(value));return isNaN(+d)?'':d.toISOString();}
const pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
export async function readPublic(url:string,fetcher:typeof fetch=fetch,maxBytes=5_000_000):Promise<string> {
  // Three attempts total: initial request plus at most two retries, including body reads.
  for(let attempt=0;attempt<3;attempt++) {
    if(attempt)await pause(500*attempt);
    try {
      const response=await fetcher(url,{headers:{Accept:'application/json, application/rss+xml, application/xml','User-Agent':'RemoteJobRadar/0.2 (personal job search)'},redirect:'manual',signal:AbortSignal.timeout(15000)});
      if(!response.ok){
        const retry=response.headers.get('retry-after');const seconds=retry?(/^\d+$/.test(retry)?Number(retry):(Date.parse(retry)-Date.now())/1000):3600;
        await response.body?.cancel();
        if([408,500,502,503,504].includes(response.status)&&!retry&&attempt<2)continue;
        const detail=response.status===429?'rate limited; wait for the next available scan':response.status===401?'authentication required':response.status===403?'access denied; no bypass attempted':response.status===404?'endpoint or board not found':response.status===410?'feed no longer available':response.status>=300&&response.status<400?'redirect refused; verify the official endpoint':'source request failed';
        throw new SourceError('HTTP '+response.status+' — '+detail+' ('+(attempt+1)+' attempt(s))',Number.isFinite(seconds)?Math.max(3600,seconds):3600);
      }
      const reader=response.body?.getReader();if(!reader)throw new SourceError('Empty response');let length=0;const decoder=new TextDecoder();let output='';
      try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>maxBytes){await reader.cancel();throw new SourceError('Response exceeds '+maxBytes/1_000_000+' MB safety limit');}output+=decoder.decode(value,{stream:true});}}catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
      return output+decoder.decode();
    }catch(error){
      if(error instanceof SourceError){error.failedRequests=attempt+1;throw error;}
      const raw=error as {name?:string;message?:string;code?:string;cause?:{code?:string;message?:string}};
      const detail=[raw.name,raw.message,raw.code,raw.cause?.code,raw.cause?.message].join(' ');
      const certificate=/CERT_|certificate|self.signed/i.test(detail);
      if(!certificate&&attempt<2)continue;
      const reason=certificate?'TLS certificate validation failed; security checks retained':/TLS|SSL|ECONNRESET|10054|forcibly closed/i.test(detail)?'TLS/connection reset before a complete response':/timeout|timed out|abort/i.test(detail)?'Connection or response timeout (15-second maximum per attempt)':/ENOTFOUND|EAI_AGAIN|DNS/i.test(detail)?'DNS lookup failed':'Network connection or response transfer failed';
      const failure=new SourceError(reason+' after '+(attempt+1)+' attempt(s); existing jobs preserved');failure.failedRequests=attempt+1;throw failure;
    }
  }throw new SourceError('Request failed after 3 attempts');
}
export function parseWwr(text:string):Feed {
  if(/<!DOCTYPE|<!ENTITY/i.test(text)||XMLValidator.validate(text)!==true)throw new SourceError('Invalid or unsafe RSS');
  const parsed=new XMLParser({ignoreAttributes:true,processEntities:true,parseTagValue:false}).parse(text);
  if(!parsed.rss?.channel)throw new SourceError('RSS schema changed');const raw=parsed.rss.channel.item;
  const items=raw?(Array.isArray(raw)?raw:[raw]):[];
  return {partial:items.length>500,jobs:items.slice(0,500).map((j:any)=>{const title=plain(j.title);const separator=title.indexOf(':');const link=safeUrl(j.link);return {id:plain(typeof j.guid==='object'?j.guid['#text']:j.guid)||link,title:separator<0?title:title.slice(separator+1).trim(),company:separator<0?'Unknown employer':title.slice(0,separator).trim(),description:plain(j.description),location:plain(j.region||j.country),sourceUrl:link,applicationUrl:link,postedDate:date(j.pubDate).slice(0,10),employment:plain(j.type),remote:true};})};
}
const array=(value:unknown,name:string):any[]=>{if(!Array.isArray(value))throw new SourceError(`${name} response schema changed`);return value;};
const parseJson=(text:string):any=>{try{return JSON.parse(text);}catch{throw new SourceError('Invalid JSON response');}};
export function parseJsonFeed(source:Source,data:any):Feed {
  const p=source.provider;
  const items=p==='remoteok'?array(data,p).filter(j=>!j.legal):p==='lever'?array(data,p):array(data?.jobs,p);
  const jobs=items.filter(j=>p!=='ashby'||j.isListed===true).slice(0,500).map((j:any):Vacancy=>{
    if(!j||typeof j!=='object')throw new SourceError('Invalid job record');
    if(p==='himalayas'&&!date(j.expiryDate))throw new SourceError('Himalayas listing lacks a valid expiry date; import refused');
    if(p==='jobicy')return {id:plain(j.id),title:plain(j.jobTitle),company:plain(j.companyName),description:plain(j.jobDescription||j.jobExcerpt),location:plain(j.jobGeo),sourceUrl:safeUrl(j.url),applicationUrl:safeUrl(j.url),postedDate:date(j.pubDate).slice(0,10),expiresAt:date(j.expiryDate),employment:plain(Array.isArray(j.jobType)?j.jobType[0]:j.jobType),remote:true,salaryText:[j.salaryCurrency,j.salaryMin,j.salaryMax,j.salaryPeriod].filter(x=>x!==undefined&&x!==null).join(' ')};
    if(p==='remotive')return {id:plain(j.id),title:plain(j.title),company:plain(j.company_name),description:plain(j.description),location:plain(j.candidate_required_location),sourceUrl:safeUrl(j.url),applicationUrl:safeUrl(j.url),postedDate:date(j.publication_date).slice(0,10),employment:plain(j.job_type).replace(/_/g,'-'),remote:true,salaryText:plain(j.salary)};
    if(p==='remoteok')return {id:plain(j.id),title:plain(j.position),company:plain(j.company),description:plain(j.description),location:plain(j.location),sourceUrl:safeUrl(j.url),applicationUrl:safeUrl(j.apply_url)||safeUrl(j.url),postedDate:date(j.date).slice(0,10),employment:'',remote:true};
    if(p==='himalayas')return {id:plain(j.guid),title:plain(j.title),company:plain(j.companyName),description:plain(j.description||j.excerpt),location:Array.isArray(j.locationRestrictions)?j.locationRestrictions.join(', '):'',countries:j.locationRestrictions===undefined?[]:array(j.locationRestrictions,'countries').map(String),timezones:array(j.timezoneRestrictions,'timezones').map(Number),sourceUrl:safeUrl(j.guid),applicationUrl:safeUrl(j.applicationLink),postedDate:'',updatedAt:date(j.pubDate),expiresAt:date(j.expiryDate),employment:plain(j.employmentType),remote:true};
    if(p==='greenhouse')return {id:plain(j.id),title:plain(j.title),company:plain(j.company_name)||source.board,description:plain(j.content),location:plain(j.location?.name),sourceUrl:safeUrl(j.absolute_url),applicationUrl:safeUrl(j.absolute_url),postedDate:date(j.first_published).slice(0,10),updatedAt:date(j.updated_at),employment:'',remote:/\b(?:remote|home[ -]based)\b/i.test(plain(j.location?.name))||/\b(?:fully|100%) remote\b/i.test(plain(j.title))};
    if(p==='lever')return {id:plain(j.id),title:plain(j.text),company:source.board,description:plain([j.descriptionPlain||j.description,...(j.lists||[]).map((l:any)=>`${l.text||''} ${l.content||''}`),j.additionalPlain||j.additional].join(' ')),location:[...(j.categories?.allLocations||[j.categories?.location||'']),j.workplaceType||''].join(' · '),sourceUrl:safeUrl(j.hostedUrl),applicationUrl:safeUrl(j.applyUrl),postedDate:'',employment:plain(j.categories?.commitment),remote:j.workplaceType==='remote'};
    if(p==='ashby')return {id:plain(j.id)||plain(j.jobUrl),title:plain(j.title),company:source.board,description:plain(j.descriptionPlain||j.descriptionHtml),location:[j.location,...(j.secondaryLocations||[]).map((l:any)=>l.location),j.workplaceType].filter(Boolean).join(' · '),sourceUrl:safeUrl(j.jobUrl),applicationUrl:safeUrl(j.applyUrl),postedDate:date(j.publishedAt).slice(0,10),employment:plain(j.employmentType),remote:j.workplaceType==='Remote'};
    throw new SourceError('Unsupported JSON provider');
  });return {jobs,partial:items.length>500||(p==='remotive'&&Number(data['total-job-count'])>items.length)};
}
async function loadSourceData(source:Source,fetcher:typeof fetch,keywords:string[]):Promise<Feed> {
  if(source.provider==='remotive')return parseJsonFeed(source,parseJson(await readPublic('https://remotive.com/api/remote-jobs?category=software-dev&limit=100',fetcher)));
  if(source.provider==='jobicy'){
    const jobs:Vacancy[]=[];const seen=new Set<string>();let cursor='';
    for(let page=0;page<3;page++){
      const url=new URL('https://jobicy.com/api/jobs');url.searchParams.set('count','100');url.searchParams.set('tag',keywords[0]||'Java');if(cursor)url.searchParams.set('cursor',cursor);
      const data=parseJson(await readPublic(url.toString(),fetcher));const feed=parseJsonFeed(source,data);jobs.push(...feed.jobs);
      if(data.hasMore===false||!data.hasMore&&!data.nextCursor)return {jobs,partial:false};
      if(typeof data.nextCursor!=='string'||!data.nextCursor||data.nextCursor.length>2000||seen.has(data.nextCursor))throw new SourceError('Invalid Jobicy pagination cursor');
      cursor=data.nextCursor;seen.add(cursor);
    }return {jobs,partial:true};
  }
  if(source.provider==='wwr')return parseWwr(await readPublic('https://weworkremotely.com/remote-jobs.rss',fetcher));
  if(source.provider==='remoteok')return parseJsonFeed(source,parseJson(await readPublic('https://remoteok.com/api',fetcher)));
  if(source.provider==='greenhouse')return parseJsonFeed(source,parseJson(await readPublic(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(source.board)}/jobs?content=true`,fetcher,10_000_000)));
  if(source.provider==='ashby')return parseJsonFeed(source,parseJson(await readPublic(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(source.board)}`,fetcher)));
  const jobs:Vacancy[]=[];let requests=0;
  if(source.provider==='lever'){
    for(let skip=0;requests<8;skip+=100){requests++;const data=parseJson(await readPublic(`https://api${source.region==='eu'?'.eu':''}.lever.co/v0/postings/${encodeURIComponent(source.board)}?mode=json&limit=100&skip=${skip}`,fetcher));const feed=parseJsonFeed(source,data);jobs.push(...feed.jobs);if(data.length<100)return {jobs,partial:false};}
  }else if(source.provider==='himalayas'){
    for(const keyword of keywords){for(let page=1;;page++){
      if(requests>=8)return {jobs,partial:true};requests++;
      const url=new URL('https://himalayas.app/jobs/api/search');url.searchParams.set('q',keyword);url.searchParams.set('sort','recent');url.searchParams.set('page',String(page));
      const data=parseJson(await readPublic(url.toString(),fetcher));const feed=parseJsonFeed(source,data);jobs.push(...feed.jobs);if(!feed.jobs.length)break;
    }}return {jobs,partial:false};
  }
  return {jobs,partial:true};
}
export async function loadSource(source:Source,fetcher:typeof fetch=fetch,keywords:string[]=['Java']):Promise<Feed> {
  let failedRequests=0;
  const counted:typeof fetch=async(input,options)=>{try{const response=await fetcher(input,options);if(!response.ok)failedRequests++;return response;}catch(error){failedRequests++;throw error;}};
  try{return {...await loadSourceData(source,counted,keywords),failedRequests};}catch(error){const failure=error instanceof SourceError?error:new SourceError('Source schema or data validation failed');failure.failedRequests=Math.max(failure.failedRequests,failedRequests);throw failure;}
}

