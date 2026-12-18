import {Component,Input,Output,EventEmitter,OnChanges,HostListener,signal} from '@angular/core';
import {CommonModule} from '@angular/common';import {FormsModule} from '@angular/forms';
import {emptyPreparation,emailTemplates,resumeLabels,type Contact,type EmailDraft,type Job,type Preparation,type Profile} from '../shared/model';
import {addBusinessDays,composeUrl,generateEmail,recommendResume,researchLinks,validatePreparation} from '../shared/preparation';
@Component({selector:'radar-preparation',standalone:true,imports:[CommonModule,FormsModule],templateUrl:'./preparation.html'})
export class PreparationComponent implements OnChanges {
 @Input({required:true}) job!:Job;@Input({required:true}) profile!:Profile;@Input() jobs:Job[]=[];@Output() saved=new EventEmitter<Job>();
 p:Preparation=emptyPreparation();original='';activeId='';contactId='';template:string=emailTemplates[0];copyFrom='';message=signal('');error=signal('');busy=signal(false);sentDate=this.today();
 templates=emailTemplates;labels=resumeLabels;contactStatuses=['unavailable','unverified','publicly listed','verified'];
 ngOnChanges(){this.p=structuredClone(this.job.preparation||emptyPreparation());this.original=JSON.stringify(this.p);if(!this.p.drafts.some(d=>d.id===this.activeId))this.activeId='';}
 today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
 dirty(){return JSON.stringify(this.p)!==this.original;}
 canLeave(){return !this.dirty()||confirm('Discard unsaved contact or email preparation changes?');}
 @HostListener('window:beforeunload',['$event']) unload(e:BeforeUnloadEvent){if(this.dirty()){e.preventDefault();e.returnValue='';}}
 recommendation(){return recommendResume(this.job,this.profile);}
 links(){return researchLinks(this.job.company);}
 available(label:string){return this.profile.resumes.some(r=>r.label===label);}
 draft(){return this.p.drafts.find(d=>d.id===this.activeId);}
 companyJobs(){return this.jobs.filter(j=>j.id!==this.job.id&&j.company.trim().toLowerCase()===this.job.company.trim().toLowerCase()&&j.preparation?.contacts.length);}
 addContact(){this.p.contacts.push({id:crypto.randomUUID(),name:'',email:'',linkedin:'',recruitmentEmail:'',website:'',careers:'',source:'',status:'unverified',verifiedDate:'',evidence:'',notes:''});}
 importLegacy(){this.p.contacts.push({id:crypto.randomUUID(),name:this.job.recruiterName,email:this.job.recruiterEmail,linkedin:this.job.recruiterLinkedin,recruitmentEmail:this.job.recruitmentEmail,website:'',careers:this.job.careerUrl,source:this.job.contactSource,status:'unverified',verifiedDate:'',evidence:this.job.contactEvidence,notes:'Copied from the original single-contact fields; verify before marking listed or verified.'});}
 copyContacts(){const other=this.companyJobs().find(j=>j.id===this.copyFrom);if(other?.preparation){for(const c of other.preparation.contacts)if(!this.p.contacts.some(x=>x.email===c.email&&x.name===c.name&&x.recruitmentEmail===c.recruitmentEmail))this.p.contacts.push({...structuredClone(c),id:crypto.randomUUID()});}}
 generate(){this.error.set('');try{validatePreparation(this.p);const c=this.p.contacts.find(c=>c.id===this.contactId);const content=generateEmail({...this.job,preparation:this.p},this.profile,this.template,c);const r=this.recommendation();const d:EmailDraft={id:crypto.randomUUID(),template:this.template,contactId:c?.id||'',to:c?.email||c?.recruitmentEmail||'',...content,resume:r.available?r.label:r.fallback,createdAt:new Date().toISOString(),sentDate:'',followUpDate:'',notes:''};this.p.drafts.push(d);this.activeId=d.id;this.message.set('Draft created locally. Review all facts, recipient and attachment before sending.');}catch(e){this.fail(e);}}
 fail(e:unknown){this.error.set(e instanceof Error?e.message:'Preparation failed');}
 async copy(value:string){try{await navigator.clipboard.writeText(value);this.message.set('Copied. No email was sent.');}catch{this.error.set('Clipboard unavailable. Select the text and copy it manually.');}}
 openCompose(d:EmailDraft){if(!confirm('Open Gmail with this recipient, subject and body? Gmail will receive this draft content. Attach the resume and send manually.'))return;window.open(composeUrl(d),'_blank','noopener,noreferrer');}
 suggestFollowUp(d:EmailDraft){d.followUpDate=addBusinessDays(this.sentDate,this.p.followUpDays);}
 async save(markSent=false){this.error.set('');this.message.set('');const p=structuredClone(this.p);const d=p.drafts.find(d=>d.id===this.activeId);let emailSentDate=this.job.emailSentDate,followUpDate=this.job.followUpDate;
 try{if(!markSent&&d?.sentDate&&d.followUpDate!==this.job.preparation?.drafts.find(x=>x.id===d.id)?.followUpDate)followUpDate=d.followUpDate;
 if(markSent){if(!d||d.sentDate)throw new Error('Select an unsent draft');if(!this.sentDate||this.sentDate>this.today())throw new Error('Choose the actual sent date, not a future date');if(!confirm('Confirm you manually sent this email. This records the communication only; it does not send or mark the job Applied.'))return;d.sentDate=this.sentDate;d.followUpDate=d.followUpDate||addBusinessDays(this.sentDate,p.followUpDays);emailSentDate=[emailSentDate,d.sentDate].sort().at(-1)!;followUpDate=d.followUpDate;}validatePreparation(p);this.busy.set(true);
 const r=await fetch('/api/jobs/'+this.job.id,{method:'PUT',headers:{'Content-Type':'application/json','X-Radar-Local':'1'},body:JSON.stringify({...this.job,preparation:p,emailSentDate,followUpDate,changeReason:markSent?'Manually recorded sent email: '+d!.template:'Saved recruiter research and email preparation'})});const data=await r.json();if(!r.ok)throw new Error(data.error||'Save failed');this.p=p;this.original=JSON.stringify(p);this.saved.emit(data);this.message.set(markSent?'Communication recorded. Application status unchanged.':'Preparation saved.');
 }catch(e){this.fail(e);}finally{this.busy.set(false);}}
}
