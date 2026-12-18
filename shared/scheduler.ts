import type {Source} from './discovery';
export interface Schedule {sourceId:string;enabled:boolean;minutes:number;nextRun:string;}
export interface ScheduledRun {id:string;sourceId:string;at:string;finishedAt:string;status:'success'|'partial'|'failed'|'skipped';message:string;scanId:string;}
export interface Scheduler {version:1;revision:number;schedules:Schedule[];runs:ScheduledRun[];heartbeat:string;}
export const defaultScheduler=():Scheduler=>({version:1,revision:0,schedules:[],runs:[],heartbeat:''});
export function validateScheduler(v:unknown):Scheduler {
 if(v===undefined)return defaultScheduler();const s=v as Scheduler;
 const timestamp=(v:unknown)=>typeof v==='string'&&(!v||Number.isFinite(Date.parse(v)));
 if(!s||s.version!==1||!Number.isInteger(s.revision)||s.revision<0||!Array.isArray(s.schedules)||s.schedules.length>21||!Array.isArray(s.runs)||s.runs.length>100||!timestamp(s.heartbeat))throw new Error('Invalid scheduler state');
 const ids=new Set<string>();for(const c of s.schedules){if(!c||typeof c.sourceId!=='string'||!/^[a-z0-9_-]{1,80}$/.test(c.sourceId)||ids.has(c.sourceId)||typeof c.enabled!=='boolean'||!Number.isInteger(c.minutes)||c.minutes<(c.sourceId==='gmail'?5:60)||c.minutes>10080||!timestamp(c.nextRun))throw new Error('Invalid schedule: Gmail minimum 5 minutes, public minimum 60 minutes, maximum 7 days');ids.add(c.sourceId);}
 for(const r of s.runs)if(!r||!['success','partial','failed','skipped'].includes(r.status)||['id','sourceId','message','scanId'].some(k=>typeof (r as any)[k]!=='string'||(r as any)[k].length>2000)||!timestamp(r.at)||!timestamp(r.finishedAt))throw new Error('Invalid scheduled history');
 return structuredClone(s);
}
export function schedulesFor(s:Scheduler,sources:Source[]):Schedule[]{return sources.map(src=>s.schedules.find(c=>c.sourceId===src.id)||{sourceId:src.id,enabled:false,minutes:src.provider==='gmail'?30:360,nextRun:''});}
export function sourceBlock(source:Source|undefined,label='JobRadar'){return !source?'Source not configured':source.provider==='wwr'?'WWR excluded from discovery':!source.enabled?'Source disabled':source.provider==='gmail'?(label==='JobRadar'?'':'Scheduled Gmail scans require the JobRadar label'):!source.lastSuccess?'Run a successful manual scan to verify this source first':'';}
export function nextExecution(schedule:Schedule,source:Source){return new Date(Math.max(Date.parse(schedule.nextRun)||0,Date.parse(source.nextScan)||0)).toISOString();}
