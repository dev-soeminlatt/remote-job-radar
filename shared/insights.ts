import {discoveryExclusion} from './discovery-policy';
import type {Job,HistoryEvent} from './model';import type {Scan} from './discovery';
export const summaryRanges=['Today','Last 24 Hours','Last 7 Days','Last 30 Days'] as const;
export type SummaryRange=typeof summaryRanges[number];
export function myanmarDate(now=Date.now()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Rangoon',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function period(range:SummaryRange,now=Date.now()){const start=range==='Today'?Date.parse(myanmarDate(now)+'T00:00:00+06:30'):now-({'Last 24 Hours':1,'Last 7 Days':7,'Last 30 Days':30}[range])*86400000;return {start,end:now,future:range==='Today'?start+86400000:now+({'Last 24 Hours':1,'Last 7 Days':7,'Last 30 Days':30}[range])*86400000};}
export interface Reminder {key:string;jobId:string;title:string;company:string;type:'Follow-up'|'Awaiting response'|'Interview';date:string;bucket:'Overdue'|'Due today'|'Upcoming';state:string;}
export function remindersFor(job:Job,now=Date.now()):Reminder[]{
 const today=myanmarDate(now),rows:Reminder[]=[];
 const add=(key:string,type:Reminder['type'],date:string)=>{const saved=job.reminders?.[key];const due=saved?.state==='rescheduled'?saved.date:date;if(!due)return;rows.push({key,jobId:job.id,title:job.title,company:job.company,type,date:due,bucket:due<today?'Overdue':due===today?'Due today':'Upcoming',state:saved?.state||'pending'});};
 // Closed listings may still have active applications; do not suppress their reminders.
 if(!job.archived&&!['Rejected','Closed','Offer'].includes(job.status)){
  if(job.followUpDate)add('followup:'+job.followUpDate,'Follow-up',job.followUpDate);
  if(job.emailSentDate&&!job.response.trim())add('response:'+job.emailSentDate,'Awaiting response',job.followUpDate||job.emailSentDate);
 }
 for(const i of job.interviews){if(Date.parse(i.at)>=now||job.reminders?.['interview:'+i.at]?.state==='rescheduled')add('interview:'+i.at,'Interview',myanmarDate(Date.parse(i.at)));}
 return rows;
}
export function jobAge(job:Job,now=Date.now()){const date=job.postedDate||job.createdAt;const start=Date.parse(date.length===10?date+'T00:00:00+06:30':date);return Math.max(0,Math.floor((now-start)/86400000));}
export function insights(jobs:Job[],events:HistoryEvent[],runs:Scan[],range:SummaryRange,now=Date.now()){
 const p=period(range,now),within=(date:string)=>{const t=Date.parse(date.length===10?date+'T00:00:00+06:30':date);return t>=p.start&&t<=p.end;};
 const fresh=jobs.filter(j=>!discoveryExclusion(j,now)&&within(j.createdAt));
 const relevant=(j:Job)=>/\bjava\b|spring[ -]?boot/i.test(j.title+' '+j.requirements.filter(r=>!!r.evidence).map(r=>r.skill).join(' '));
 const review=(j:Job)=>j.importReview||!!j.duplicateReview||['Unclear','Potentially eligible'].includes(j.evaluation.eligibility)||j.evaluation.coverage<70||j.evaluation.gaps.length>0;
 const groups=[{label:'Newly discovered jobs',jobs:fresh},{label:'Java / Spring Boot opportunities',jobs:fresh.filter(relevant)},{label:'High-priority matches',jobs:fresh.filter(j=>j.evaluation.highPriority&&!j.vacancyClosed&&!j.archived)},{label:'Potentially Myanmar-eligible',jobs:fresh.filter(j=>j.evaluation.eligibility==='Potentially eligible')},{label:'Confirmed Myanmar-eligible',jobs:fresh.filter(j=>j.evaluation.eligibility==='Eligible')},{label:'Manual review',jobs:fresh.filter(review)}].map(g=>({label:g.label,count:g.jobs.length,ids:g.jobs.map(j=>j.id)}));
 const reached=(status:string)=>new Set(events.filter(e=>e.to===status&&e.from!==status&&within(e.at)).map(e=>e.jobId)).size;
 const allReminders=jobs.flatMap(j=>remindersFor(j,now));const reminders=allReminders.filter(r=>!['completed','dismissed'].includes(r.state)&&Date.parse(r.date+'T00:00:00+06:30')<p.future).sort((a,b)=>a.date.localeCompare(b.date));
 const stats=[{label:'Jobs discovered',count:fresh.length},{label:'Jobs shortlisted',count:reached('Shortlisted')},{label:'Applications submitted',count:jobs.filter(j=>within(j.applicationDate)).length},{label:'Recruiters contacted',count:jobs.filter(j=>within(j.emailSentDate)||j.preparation?.drafts.some(d=>within(d.sentDate))).length},{label:'Interviews',count:jobs.reduce((n,j)=>n+j.interviews.filter(i=>within(i.at)).length,0)},{label:'Offers',count:reached('Offer')},{label:'Rejections',count:reached('Rejected')}];
 const sources=[...new Set(jobs.map(j=>j.source))].map(source=>({source,discovered:fresh.filter(j=>j.source===source).length,applications:jobs.filter(j=>j.source===source&&within(j.applicationDate)).length}));
 return {range,timezone:'Asia/Rangoon',groups,stats,sources,reminders,resolved:allReminders.filter(r=>['completed','dismissed'].includes(r.state)),failed:runs.filter(r=>within(r.startedAt)&&(r.status!=='success'||r.failedRequests>0)),followUps:reminders.filter(r=>r.type==='Follow-up').length,upcomingInterviews:reminders.filter(r=>r.type==='Interview').length};
}
