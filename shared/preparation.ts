import {emailTemplates,resumeLabels,type Contact,type EmailDraft,type Job,type Preparation,type Profile} from './model';
const date=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const url=(s:string)=>{try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
const email=(s:string)=>/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s);
export function validatePreparation(value:unknown):Preparation {
 const p=value as Preparation;
 if(!p||!Array.isArray(p.contacts)||p.contacts.length>30||!Array.isArray(p.drafts)||p.drafts.length>100||!Number.isInteger(p.followUpDays)||p.followUpDays<1||p.followUpDays>60||typeof p.verifiedDetails!=='boolean'||typeof p.detailsSource!=='string'||p.detailsSource.length>2000||p.detailsSource&&!url(p.detailsSource)||p.verifiedDetails&&!p.detailsSource)throw new Error('Invalid preparation settings or missing verified vacancy source');
 const ids=new Set<string>();
 for(const c of p.contacts){
  for(const k of ['id','name','email','linkedin','recruitmentEmail','website','careers','source','status','verifiedDate','evidence','notes'] as const)if(typeof c?.[k]!=='string'||c[k].length>2000)throw new Error('Invalid contact field');
  if(!c.id||ids.has(c.id))throw new Error('Duplicate contact identity');ids.add(c.id);
  if(!['unavailable','unverified','publicly listed','verified'].includes(c.status))throw new Error('Invalid contact status');
  for(const k of ['linkedin','website','careers','source'] as const)if(c[k]&&!url(c[k]))throw new Error('Invalid contact URL');
  if(c.email&&!email(c.email)||c.recruitmentEmail&&!email(c.recruitmentEmail))throw new Error('Invalid contact email');
  if(c.verifiedDate&&!date(c.verifiedDate)||['publicly listed','verified'].includes(c.status)&&(!c.source||!c.evidence.trim()||!c.verifiedDate))throw new Error('Listed/verified contacts require source, evidence and verification date');
 }
 const drafts=new Set<string>();
 for(const d of p.drafts){
  for(const k of ['id','template','contactId','to','subject','body','resume','createdAt','sentDate','followUpDate','notes'] as const)if(typeof d?.[k]!=='string'||d[k].length>(k==='body'?20000:2000))throw new Error('Invalid email draft');
  if(!d.id||drafts.has(d.id)||!emailTemplates.includes(d.template as any)||d.to&&!email(d.to)||!d.createdAt.endsWith('Z')||isNaN(Date.parse(d.createdAt))||d.sentDate&&!date(d.sentDate)||d.followUpDate&&!date(d.followUpDate)||d.resume&&!resumeLabels.includes(d.resume as any))throw new Error('Invalid draft identity, recipient or dates');drafts.add(d.id);
  if(d.sentDate&&(!d.to||!d.subject.trim()||!d.body.trim()))throw new Error('Sent communication requires recipient, subject and body');
 }
 return structuredClone(p);
}
export function recommendResume(job:Job,profile:Profile){
 const text=(job.title+' '+job.requirements.filter(r=>r.evidence.trim()).map(r=>r.skill).join(' ')).toLowerCase();
 const java=/\bjava\b|spring/.test(text),full=/full[ -]?stack|angular/.test(text),back=/back[ -]?end/.test(text);
 const label=java&&full?resumeLabels[0]:java?resumeLabels[2]:back?resumeLabels[3]:full?resumeLabels[4]:resumeLabels[1];
 return {label,available:profile.resumes.some(r=>r.label===label),fallback:profile.resumes[0]?.label||'',reason:`${java?'Java/Spring':back?'Backend':full?'Full-stack':'General software engineering'} evidence in the title or documented requirements${full&&java?' with full-stack/Angular emphasis':''}. ${job.importReview?'Provisional: verify the original vacancy requirements.':'Review the actual requirements before choosing an attachment.'}`};
}
export function addBusinessDays(start:string,days:number){const d=new Date(start+'T12:00:00Z');for(let n=0;n<days;){d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()!==0&&d.getUTCDay()!==6)n++;}return d.toISOString().slice(0,10);}
export function applicationConfirmed(job:Job){return !!job.applicationDate&&['Applied','Recruiter Contacted','Interviewing','Offer','Rejected','Closed'].includes(job.status);}
export function generateEmail(job:Job,profile:Profile,template:string,contact?:Contact):Pick<EmailDraft,'subject'|'body'> {
 if(!emailTemplates.includes(template as any))throw new Error('Choose an email template');
 if(['Recruiter outreach after applying','Application follow-up'].includes(template)&&!applicationConfirmed(job))throw new Error('Record the actual application date and an applied-stage status first');
 if(template==='Interview follow-up'&&!job.interviews.some(i=>Date.parse(i.at)<=Date.now()))throw new Error('Record a completed interview first');
 const verified=job.preparation?.verifiedDetails===true;
 if(!verified&&['Job application','Recruiter outreach after applying','Application follow-up','Interview follow-up'].includes(template))throw new Error('Verify vacancy details and record their source before generating a role-specific email');
 const skills=profile.skills.filter(s=>job.requirements.some(r=>r.evidence.trim()&&r.skill.toLowerCase()===s.toLowerCase())).slice(0,5);
 const experience=`I have ${profile.years}+ years of software development experience${profile.remoteYears?`, including ${profile.remoteYears} years working remotely`:''}.`;
 const technologies=skills.length&&verified?` My relevant technologies include ${skills.join(', ')}.`:'';
 const achievement=verified?profile.achievements?.find(a=>a.skills.some(s=>skills.includes(s))):undefined;
 const role=`${job.title} at ${job.company}`;
 const openings:Record<string,string>={
 'Job application':`I would like to apply for the ${role} position.`,
 'Recruiter outreach after applying':`I applied for the ${role} position on ${job.applicationDate} and would welcome the opportunity to discuss my fit.`,
 'Remote opportunity enquiry':verified?`I am interested in the ${role} opportunity. Are applicants working fully remotely from Myanmar eligible?`:'I am exploring software engineering opportunities that support fully remote work from Myanmar. Could you advise on suitable openings?',
 'General recruitment agency enquiry':'I am seeking software engineering opportunities that support fully remote work from Myanmar. I would appreciate your guidance on suitable vacancies.',
 'Application follow-up':`I am following up on my application for ${role}, submitted on ${job.applicationDate}. Could you share any updates on the recruitment process?`,
 'Interview follow-up':`Thank you for the interview for ${role}. I appreciated the opportunity to discuss the position and would welcome information about the next steps.`};
 const greeting=contact?.name&&['publicly listed','verified'].includes(contact.status)?`Dear ${contact.name},`:'Dear recruitment team,';
 return {subject:template==='General recruitment agency enquiry'||!verified?`${template} — Remote software engineering`:`${template} — ${job.title}`,body:`${greeting}\n\n${openings[template]}\n\n${experience}${technologies}${achievement?'\n'+achievement.text:''}\n\nMy preference is to work fully remotely from Myanmar.${verified&&job.url?'\nRole reference: '+job.url:''}\n\nThank you for your time and consideration.\n\nBest regards,\n${profile.name||'[Your name]'}`};
}
export function composeUrl(d:EmailDraft){const u=new URL('https://mail.google.com/mail/');u.search=new URLSearchParams({view:'cm',fs:'1',to:d.to,su:d.subject,body:d.body}).toString();return u.toString();}
export function researchLinks(company:string){return ['recruiter LinkedIn','careers official website','recruitment contact email'].map(query=>({label:query,url:'https://www.google.com/search?q='+encodeURIComponent('"'+company+'" '+query)}));}
