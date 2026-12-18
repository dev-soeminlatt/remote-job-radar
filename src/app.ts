import {discoveryView} from '../shared/discovery-policy';
import {SchedulerComponent} from './scheduler';
import {InsightsComponent} from './insights';
import {jobAge} from '../shared/insights';
import {providerNames,type Provider,type Listing} from '../shared/discovery';
import {Component,signal,computed,HostListener,ViewChild} from '@angular/core';
import {CommonModule} from '@angular/common';import {FormsModule} from '@angular/forms';
import {categories,eligibilityClasses,emptyJob,resumeLabels,statuses,type Job,type Profile,type HistoryEvent,type Backup} from '../shared/model';
import {evaluate} from '../shared/domain';import {sampleJobs} from './samples';
import {PreparationComponent} from './preparation';
import {GmailComponent} from './gmail';
import {SourcesComponent} from './sources';
import {DialogDirective} from './dialog';

@Component({selector:'app-root',standalone:true,imports:[CommonModule,FormsModule,DialogDirective,SourcesComponent,GmailComponent,PreparationComponent,SchedulerComponent,InsightsComponent],templateUrl:'./app.html'})
export class AppComponent {
  @ViewChild(PreparationComponent) preparation?:PreparationComponent;
  closeDetail(){if(!this.preparation||this.preparation.canLeave())this.detail.set(null);}
  async preparationSaved(job:Job){this.jobs.update(rows=>rows.map(j=>j.id===job.id?job:j));await this.open(job);}

  seniority=signal('');technology=signal('');scopeFilter=signal('');
  sourceSalary(job:Job){return job.description.match(/Source salary \(unconverted\): ([^\n]+)/)?.[1]||'';}

  manualJob(source:string){this.newJob();this.draft.source=source;this.draft.importReview=true;this.original=JSON.stringify(this.draft);}
  jobs=signal<Job[]>([]);profile=signal<Profile|null>(null);view=signal('Overview');query=signal('');eligibility=signal('');status=signal('');source=signal('');employment=signal('');market=signal('');minScore=signal<number|null>(null);postedAfter=signal('');sort=signal('Posted date');
  error=signal('');notice=signal('');loading=signal(true);busy=signal(false);detail=signal<Job|null>(null);listings=signal<Listing[]>([]);history=signal<HistoryEvent[]>([]);editing=signal(false);dirty=false;
  draft:any=emptyJob();original='';pendingBackup=signal<Backup|null>(null);restorePreview:any=null;
  statuses=statuses;eligibilities=eligibilityClasses;categories=categories;resumeLabels=resumeLabels;
  scopes=['Worldwide','Myanmar','APAC','International contractor','Remote unspecified','Restricted elsewhere','Hybrid','On-site','Relocation','Conflicting evidence'];
  markets=['Worldwide','Myanmar','APAC','Japan','Singapore','Asia-Pacific','Malaysia','Australia','Hong Kong','Thailand','Philippines','United Kingdom','Europe','United States','UAE'];
  age=jobAge;
  openById(id:string){const j=this.jobs().find(j=>j.id===id);if(j)void this.open(j);}
  views=['Daily summary & reminders','Auto-Scan & Sources','Overview','All jobs','Unknown Posted Date','Saved records','Newly discovered','High priority','Manual review','Shortlisted','Preparing','Applied','Recruiter Contacted','Interviewing','Offer','Rejected','Closed / archived'];
  sortOptions=['Posted date','Discovery date','Match score','Follow-up date','Company'];
  sources=computed(()=>[...new Set(this.jobs().map(j=>j.source))].sort());
  base=computed(()=>this.jobs().filter(j=>{
    const q=this.query().toLowerCase();const senior=/\b(senior|sr\.?|lead|staff|principal)\b/i.test(j.title);return (!this.scopeFilter()||j.remoteScope===this.scopeFilter())&&(!this.seniority()||(this.seniority()==='senior'?senior:!senior))&&(!this.technology()||/\bjava\b|spring\s*boot/i.test(j.title+' '+j.description))&& (!q||[j.title,j.company,j.description,...j.requirements.map(r=>r.skill)].join(' ').toLowerCase().includes(q))&&(!this.eligibility()||j.evaluation.eligibility===this.eligibility())&&(!this.status()||j.status===this.status())&&(!this.source()||j.source===this.source())&&(!this.employment()||j.employment===this.employment())&&(!this.market()||(j.market+' '+j.location).toLowerCase().includes(this.market().toLowerCase()))&&(this.minScore()===null||(j.evaluation.score!==null&&j.evaluation.score>=this.minScore()!))&&(!this.postedAfter()||!!j.postedDate&&j.postedDate>=this.postedAfter());
  }));
  visible=computed(()=>this.base().filter(j=>this.inView(j,this.view())).sort((a,b)=>{
    switch(this.sort()) {
      case 'Match score':return (b.evaluation.score??-1)-(a.evaluation.score??-1)||b.createdAt.localeCompare(a.createdAt);
      case 'Posted date':return (b.postedDate||'').localeCompare(a.postedDate||'');
      case 'Follow-up date':return (a.followUpDate||'9999').localeCompare(b.followUpDate||'9999');
      case 'Company':return a.company.localeCompare(b.company);
      default:return b.createdAt.localeCompare(a.createdAt);
    }
  }));
  page=signal(1);pageSize=20;paged=computed(()=>this.visible().slice((this.page()-1)*this.pageSize,this.page()*this.pageSize));
  constructor(){void this.reload();}
  @HostListener('window:beforeunload',['$event']) unload(event:BeforeUnloadEvent){if(this.editing()&&this.hasChanges()){event.preventDefault();event.returnValue='';}}
  @HostListener('document:keydown.escape') escape(){if(this.busy())return;if(this.editing())this.closeEditor();else if(this.pendingBackup())this.pendingBackup.set(null);else this.closeDetail();}
  async api(path:string,method='GET',data?:unknown) {
    const response=await fetch('/api'+path,{method,headers:method==='GET'?{}:{'Content-Type':'application/json','X-Radar-Local':'1'},body:data===undefined?undefined:JSON.stringify(data)});
    const payload=await response.json();if(!response.ok)throw new Error(payload.error||'Request failed');return payload;
  }
  async reload() {this.loading.set(true);try {const [jobs,profile]=await Promise.all([this.api('/jobs'),this.api('/profile')]);this.jobs.set(jobs);this.profile.set(profile);}catch(e){this.fail(e);}finally{this.loading.set(false);}}
  fail(e:unknown){this.error.set(e instanceof Error?e.message:'Something went wrong');}
  eligibilityLabel(value:string){return value==='Unclear'||value==='Potentially eligible'?'Eligibility Unknown':value;}
  inView(j:Job,view:string) {return discoveryView(j,view);}
  count(view:string){return this.base().filter(j=>this.inView(j,view)).length;}
  navigate(view:string){this.view.set(view);this.page.set(1);}
  resetFilters(){this.scopeFilter.set('');this.seniority.set('');this.technology.set('');this.query.set('');this.eligibility.set('');this.status.set('');this.source.set('');this.employment.set('');this.market.set('');this.minScore.set(null);this.postedAfter.set('');this.page.set(1);}
  newJob(){this.detail.set(null);this.draft=emptyJob();this.original=JSON.stringify(this.draft);this.editing.set(true);this.error.set('');}
  edit(job:Job){if(this.preparation&&!this.preparation.canLeave())return;this.draft=structuredClone(job);this.draft.changeReason='';this.original=JSON.stringify(this.draft);this.editing.set(true);this.error.set('');}
  hasChanges(){return JSON.stringify(this.draft)!==this.original;}
  closeEditor(){if(!this.hasChanges()||confirm('Discard unsaved changes?'))this.editing.set(false);}
  sourceName(key:string){return providerNames[key.split('|')[0] as Provider]||'Public source';}
  async open(job:Job){this.detail.set(job);this.history.set([]);this.listings.set([]);try {const [history,listings]=await Promise.all([this.api(`/jobs/${job.id}/history`),this.api(`/jobs/${job.id}/listings`)]);if(this.detail()?.id===job.id){this.history.set(history);this.listings.set(listings);}}catch(e){this.fail(e);}}
  preview(){return this.profile()?evaluate(this.draft,this.profile()!):null;}
  addRequirement(){this.draft.requirements.push({skill:'',category:0,mandatory:true,assessment:'resume',evidence:''});}
  toggleNA(index:number,checked:boolean){this.draft.notApplicable=checked?[...this.draft.notApplicable,index]:this.draft.notApplicable.filter((i:number)=>i!==index);}
  async save(){if(this.busy())return;this.busy.set(true);this.error.set('');try {
    const saved=await this.api(this.draft.id?`/jobs/${this.draft.id}`:'/jobs',this.draft.id?'PUT':'POST',this.draft);
    this.editing.set(false);await this.reload();await this.open(saved);this.notice.set('Job saved to the local database.');
  }catch(e){this.fail(e);}finally{this.busy.set(false);}}
  async remove(job:Job){const title=prompt('Permanently delete this job and its application history? Export a backup first, or use Archive to retain history. Type the exact job title to delete:');if(title===null)return;this.busy.set(true);try {await this.api(`/jobs/${job.id}`,'DELETE',{confirm:title,revision:job.revision});this.detail.set(null);await this.reload();this.notice.set('Job and its history deleted.');}catch(e){this.fail(e);}finally{this.busy.set(false);}}
  async archive(job:Job){if(this.preparation&&!this.preparation.canLeave())return;this.busy.set(true);try {const saved=await this.api(`/jobs/${job.id}`,'PUT',{...job,archived:!job.archived,changeReason:job.archived?'Restored from archive':'Archived manually'});await this.reload();await this.open(saved);}catch(e){this.fail(e);}finally{this.busy.set(false);}}
  async samples(){if(!confirm('Add four clearly labeled synthetic jobs to your local database? These are not real vacancies.'))return;this.busy.set(true);let added=0;try {for(const job of sampleJobs()){await this.api('/jobs','POST',job);added++;}this.notice.set(`Added ${added} sample jobs.`);}catch(e){this.fail(e);}finally{await this.reload();this.busy.set(false);}}
  download(data:unknown,name:string){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async backup(){try {const {backup}=await this.api('/backup');this.download(backup,`radar-backup-${new Date().toISOString().slice(0,10)}.json`);this.notice.set('Private backup exported. Keep it outside Git and shared folders.');}catch(e){this.fail(e);}}
  async recovery(){try{this.download(await this.api('/recovery'),'radar-pre-restore-backup.json');}catch(e){this.fail(e);}}
  async chooseBackup(event:Event){const element=event.target as HTMLInputElement;const file=element.files?.[0];element.value='';if(!file)return;this.error.set('');try {if(file.size>20_000_000)throw new Error('Maximum backup size is 20 MB');const data=JSON.parse(await file.text());this.restorePreview=await this.api('/restore/preview','POST',data);this.pendingBackup.set(data);}catch(e){this.fail(e);}}
  async restore(){if(!this.pendingBackup()||!confirm('Replace all current jobs, history and candidate profile with this backup? A local pre-restore recovery copy will be saved.'))return;this.busy.set(true);try {await this.api('/restore','POST',{backup:this.pendingBackup(),expectedGeneration:this.restorePreview.generation});this.pendingBackup.set(null);this.restorePreview=null;this.detail.set(null);await this.reload();this.notice.set('Backup restored. Previous data is available through Download recovery copy.');}catch(e){this.fail(e);}finally{this.busy.set(false);}}
  resumeAvailable(label:string){return this.profile()?.resumes.some(r=>r.label===label);}
  badge(value:string){return value==='Eligible'?'good':value==='Ineligible'?'bad':'review';}
  addInterview(){this.draft.interviews.push({at:'',timezone:'Asia/Rangoon',notes:''});}
  setInterview(i:number,value:string){if(value){const date=new Date(value);if(!isNaN(date.getTime()))this.draft.interviews[i].at=date.toISOString();}}
  localInterview(at:string){if(!at)return '';const d=new Date(at);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
  interviewLabel(i:{at:string;timezone:string}){try{return new Intl.DateTimeFormat('en',{dateStyle:'medium',timeStyle:'short',timeZone:i.timezone}).format(new Date(i.at))+` (${i.timezone})`;}catch{return 'Invalid interview date';}}
}
