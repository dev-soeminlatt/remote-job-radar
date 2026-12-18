export const providers=['wwr','himalayas','remoteok','greenhouse','lever','ashby','gmail','jobicy','remotive'] as const;
export type Provider=typeof providers[number];
export const providerNames:Record<Provider,string>={wwr:'We Work Remotely',himalayas:'Himalayas',remoteok:'Remote OK',greenhouse:'Greenhouse',lever:'Lever',ashby:'Ashby',gmail:'Gmail Job Alerts',jobicy:'Jobicy',remotive:'Remotive'};
export interface Source {pauseReason?:string;id:string;provider:Provider;board:string;region:'global'|'eu';enabled:boolean;lastSuccess:string;nextScan:string;}
export interface Scan {excluded?:Partial<Record<import('./discovery-policy').ExclusionReason,number>>;retrieved?:number;relevant?:number;id:string;sourceId:string;name:string;startedAt:string;finishedAt:string;status:'success'|'partial'|'failed';imported:number;duplicates:number;possibleDuplicates:number;filtered:number;failedRequests:number;error:string;}
export interface Listing {key:string;jobId:string;sourceUrl:string;applicationUrl:string;lastSeen:string;evidence?:string;}
export interface Discovery {version:1;gmail?:import('./gmail').GmailState;sources:Source[];keywords:string[];markets:string[];runs:Scan[];listings:Listing[];}
export const defaultDiscovery=():Discovery=>({version:1,sources:providers.filter(p=>p!=='gmail').map(provider=>({id:provider,provider,board:'',region:'global',enabled:false,lastSuccess:'',nextScan:''})),keywords:['Java','Spring Boot','Angular','backend','full stack','full-stack','Senior Software Engineer','PostgreSQL','MongoDB'],markets:['Myanmar','Worldwide','APAC'],runs:[],listings:[]});
export function validateSettings(value:any):Pick<Discovery,'sources'|'keywords'|'markets'> {
  if(!value||!Array.isArray(value.sources)||value.sources.length>20)throw new Error('At most 20 sources allowed');
  const ids=new Set<string>(),endpoints=new Set<string>();
  const sources=value.sources.map((s:any)=>{
    if(!s||typeof s.id!=='string'||!/^[a-z0-9_-]{1,80}$/.test(s.id)||ids.has(s.id)||!providers.includes(s.provider)||typeof s.board!=='string'||!/^[-a-zA-Z0-9_]{0,80}$/.test(s.board)||!['global','eu'].includes(s.region)||typeof s.enabled!=='boolean')throw new Error('Invalid source configuration');
    if(s.enabled&&['greenhouse','lever','ashby'].includes(s.provider)&&!s.board)throw new Error('An enabled company board needs its public board name');
    if(!['greenhouse','lever','ashby'].includes(s.provider)&&s.board||s.provider!=='lever'&&s.region!=='global')throw new Error('Board and region do not apply to this provider');
    if(s.provider==='gmail'&&(s.id!=='gmail'||s.board||s.region!=='global'))throw new Error('Invalid Gmail source');
    const endpoint=`${s.provider}|${s.region}|${s.board.toLowerCase()}`;if(endpoints.has(endpoint))throw new Error('Configure each source endpoint only once');endpoints.add(endpoint);
    if(s.pauseReason!==undefined&&(typeof s.pauseReason!=='string'||s.pauseReason.length>500))throw new Error('Invalid source pause reason');
    ids.add(s.id);return {id:s.id,provider:s.provider,board:s.board,region:s.region,enabled:s.provider!=='wwr'&&!s.pauseReason&&s.enabled,...(s.pauseReason?{pauseReason:s.pauseReason}:{}),lastSuccess:'',nextScan:''} as Source;
  });
  const strings=(v:any,label:string)=>{if(!Array.isArray(v)||!v.length||v.length>30||v.some((s:any)=>typeof s!=='string'||!s.trim()||s.length>100))throw new Error(`Enter 1–30 ${label}`);return [...new Set<string>(v.map((s:string)=>s.trim()))];};
  return {sources,keywords:strings(value.keywords,'keywords'),markets:strings(value.markets,'target markets')};
}

export const sourceInterval=(provider:Provider)=>provider==='remotive'?21600:provider==='gmail'?300:3600;

// Public endpoints verified by the local source audit; this is not eligibility evidence.
export const verifiedSources:[Provider,string][]=[['greenhouse','canonical'],['greenhouse','elastic'],['greenhouse','missiononemedia'],['lever','binance'],['ashby','camunda'],['jobicy',''],['remotive',''],['greenhouse','binance'],['greenhouse','teravision'],['greenhouse','databento'],['lever','azul']];
export function isVerified(s:Source){return s.provider!=='wwr'&&(!!s.lastSuccess||s.region==='global'&&verifiedSources.some(([p,b])=>s.provider===p&&s.board===b));}
export function sourceCatalog(sources:Source[]):Source[]{
 const result=sources.map(s=>({...s,enabled:s.provider!=='wwr'&&!s.pauseReason&&s.enabled}));
 for(const [provider,board] of [...verifiedSources,...(['wwr','himalayas','remoteok'] as Provider[]).map(p=>[p,''] as [Provider,string])]){
  if(result.some(s=>s.provider===provider&&s.board===board&&s.region==='global'))continue;
  const empty=board&&result.find(s=>s.provider===provider&&!s.board&&!s.enabled&&s.region==='global');
  if(empty){empty.board=board;continue;}
  if(result.length>=20)continue;
  let id='catalog-'+provider+(board?'-'+board:'');while(result.some(s=>s.id===id))id+='x';
  result.push({id,provider,board,region:'global',enabled:false,lastSuccess:'',nextScan:''});
 }return result;
}


