export const statuses = ['Discovered','Shortlisted','Preparing','Applied','Recruiter Contacted','Interviewing','Offer','Rejected','Closed'] as const;
export const eligibilityClasses = ['Eligible','Potentially eligible','Unclear','Ineligible'] as const;
export const resumeLabels = ['Senior Java Full Stack Developer','Senior Software Engineer','Senior Java Developer','Senior Backend Developer','Senior Full Stack Developer'] as const;
export const categories = [
  {name:'Java / Spring Boot', weight:25}, {name:'Angular / full stack',weight:10},
  {name:'Backend / REST',weight:15}, {name:'Databases / caching',weight:10},
  {name:'Experience',weight:15}, {name:'Infrastructure / DevOps',weight:10}
] as const;
export type Status = typeof statuses[number];
export type Eligibility = typeof eligibilityClasses[number];
export interface Profile { name?:string; achievements?:{text:string;skills:string[];source:string}[]; version:string; source:string; years:number; remoteYears:number; skills:string[]; resumes:{label:string;filename:string;sha256:string}[]; }
export interface Requirement { skill:string; category:number; mandatory:boolean; assessment:'resume'|'missing'|'unknown'|'partial'; evidence:string; }
export interface Evaluation { technical:number|null; score:number|null; coverage:number; eligibility:Eligibility; reason:string; highPriority:boolean; gaps:string[]; breakdown:{name:string;weight:number;fraction:number;known:boolean;detail:string}[]; rulesVersion:string; profileVersion:string; }
export interface Job {
  reminders?:Record<string,{state:'completed'|'dismissed'|'rescheduled';at:string;date:string}>;
  lastVerifiedDate?:string;
  preparation?: Preparation;
  sourceUrl:string; sourceUpdatedAt:string; sourceExpiresAt:string; sourceRemovedAt:string; importReview:boolean; duplicateReview:string;
  id:string; revision:number; title:string; company:string; description:string; location:string; market:string;
  url:string; source:string; externalId:string; postedDate:string; createdAt:string; updatedAt:string; sample:boolean;
  employment:string; salaryMin:number|null; salaryMax:number|null; currency:string; salaryPeriod:string;
  remoteScope:'Worldwide'|'Myanmar'|'APAC'|'International contractor'|'Remote unspecified'|'Restricted elsewhere'|'Hybrid'|'On-site'|'Relocation'|'Conflicting evidence';
  remoteEvidence:string; eligibilityOverride:Eligibility|''; overrideReason:string;
  requirements:Requirement[]; notApplicable:number[]; requiredYears:number|null;
  status:Status; archived:boolean; vacancyClosed:boolean; applicationDate:string; resumeVersion:string;
  recruiterName:string; recruiterEmail:string; recruiterLinkedin:string; recruitmentEmail:string; careerUrl:string;
  contactSource:string; contactStatus:'unavailable'|'unverified'|'publicly listed'|'verified'; contactEvidence:string;
  emailSentDate:string; followUpDate:string; response:string; interviews:{at:string;timezone:string;notes:string}[]; notes:string;
  changeReason:string; evaluation:Evaluation;
}
export interface Contact { id:string; name:string; email:string; linkedin:string; recruitmentEmail:string; website:string; careers:string; source:string; status:'unavailable'|'unverified'|'publicly listed'|'verified'; verifiedDate:string; evidence:string; notes:string; }
export const emailTemplates=['Job application','Recruiter outreach after applying','Remote opportunity enquiry','General recruitment agency enquiry','Application follow-up','Interview follow-up'] as const;
export interface EmailDraft { id:string; template:string; contactId:string; to:string; subject:string; body:string; resume:string; createdAt:string; sentDate:string; followUpDate:string; notes:string; }
export interface Preparation { contacts:Contact[]; drafts:EmailDraft[]; followUpDays:number; verifiedDetails:boolean; detailsSource:string; }
export function emptyPreparation():Preparation {return {contacts:[],drafts:[],followUpDays:6,verifiedDetails:false,detailsSource:''};}
export interface HistoryEvent { id:string;jobId:string;at:string;kind:string;from:string;to:string;reason:string;changed:string[];changes?:Record<string,{before:unknown;after:unknown}>;evaluation:Evaluation; }
export interface Backup { scheduler?:import('./scheduler').Scheduler; formatVersion:1; exportedAt:string; profile:Profile; jobs:Job[]; events:HistoryEvent[]; checksum:string; discovery?:import('./discovery').Discovery; }
export function emptyJob(): Omit<Job,'evaluation'> {
  return {sourceUrl:'',sourceUpdatedAt:'',sourceExpiresAt:'',sourceRemovedAt:'',importReview:false,duplicateReview:'',id:'',revision:0,title:'',company:'',description:'',location:'',market:'Worldwide',url:'',source:'Manual',externalId:'',postedDate:'',createdAt:'',updatedAt:'',sample:false,
    employment:'Unknown',salaryMin:null,salaryMax:null,currency:'SGD',salaryPeriod:'Monthly',remoteScope:'Remote unspecified',remoteEvidence:'',eligibilityOverride:'',overrideReason:'',requirements:[],notApplicable:[],requiredYears:null,
    status:'Discovered',archived:false,vacancyClosed:false,applicationDate:'',resumeVersion:'',recruiterName:'',recruiterEmail:'',recruiterLinkedin:'',recruitmentEmail:'',careerUrl:'',contactSource:'',contactStatus:'unavailable',contactEvidence:'',emailSentDate:'',followUpDate:'',response:'',interviews:[],notes:'',changeReason:''};
}
