import {parseFragment} from 'parse5';
import {canonicalUrl} from '../shared/domain';
import {type AlertPlatform} from '../shared/gmail';
import {safeUrl,type Vacancy} from './sources';

const role=/\b(?:engineer|developer|programmer|backend|full[ -]?stack|java|spring boot)\b/i;
const plain=(value:string)=>value.replace(/\s+/g,' ').trim();
export const hostMatches=(host:string,domain:string)=>host===domain||host.endsWith('.'+domain);
export function senderPlatform(from:string,platforms:AlertPlatform[]) {
  const address=from.match(/<([^<>\s]+@[^<>\s]+)>/)?.[1]||from.trim();
  const domain=address.match(/^[^@\s]+@([a-z0-9.-]+)$/i)?.[1]?.toLowerCase();
  return domain?platforms.find(p=>p.enabled&&p.domains.some(d=>hostMatches(domain,d))):undefined;
}
// Decode only embedded destinations; never follow links, trackers or redirects.
export function alertUrl(raw:string,p:AlertPlatform):string {
  let value=raw.replace(/&amp;/g,'&');
  for(let i=0;i<3;i++){if(!safeUrl(value))return '';const u=new URL(value);if(!p.domains.some(d=>hostMatches(u.hostname,d)))return '';
    const embedded=['url','target','redirect','redirectUrl','dest','destination'].map(k=>u.searchParams.get(k)).find(v=>v?.startsWith('https://'));if(embedded){value=embedded;continue;}
    if(hostMatches(u.hostname,'linkedin.com')){const id=u.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1];return id?`https://www.linkedin.com/jobs/view/${id}`:'';}
    if(/(^|\.)indeed\./.test(u.hostname)){const id=u.searchParams.get('jk')||u.searchParams.get('vjk');return id&&/^[a-z0-9]+$/i.test(id)?`https://${u.hostname}/viewjob?jk=${id}`:'';}
    if(!/\/(?:jobs?|positions?|careers?|job-detail)\//i.test(u.pathname))return '';
    for(const k of [...u.searchParams.keys()])if(/^(?:trackingId|refId|trk|tracking|ref|source|origin)$/i.test(k))u.searchParams.delete(k);
    return canonicalUrl(u.toString())||'';
  }return '';
}
export function platformIdentity(url:string,p:AlertPlatform):string {
  const u=new URL(url);const numeric=u.pathname.match(/\/(?:job|jobs|view)\/(\d+)(?:\/|$)/)?.[1]||u.searchParams.get('jk')||(/(^|\.)foundit\./.test(u.hostname)?u.pathname.match(/-(\d+)\/?$/)?.[1]:'');
  return `${p.name.toLowerCase()}:${numeric||url}`;
}
type Node=any;
const attr=(n:Node,key:string):string=>n.attrs?.find((a:any)=>a.name===key)?.value||'';
function text(n:Node):string {if(['script','style','noscript'].includes(n.nodeName))return '';if(n.nodeName==='#text')return n.value||'';return (n.childNodes||[]).map((c:Node)=>text(c)).join(['div','p','tr','td','li','article','br'].includes(n.nodeName)?'\n':' ');}
function walk(n:Node,out:Node[]=[]):Node[]{out.push(n);for(const child of n.childNodes||[])walk(child,out);return out;}
function bodyParts(payload:any):{html:string;plain:string} {
  const out={html:'',plain:''};let parts=0,size=0;
  const visit=(part:any,depth:number)=>{if(++parts>100||depth>20)throw new Error('MIME structure exceeds limits');if(part.filename||part.body?.attachmentId)return;
    if(['text/html','text/plain'].includes(part.mimeType)&&part.body?.data){const raw=String(part.body.data);size+=raw.length;if(size>2_000_000)throw new Error('Alert body exceeds limit');const bytes=Uint8Array.from(atob(raw.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));out[part.mimeType==='text/html'?'html':'plain']+=new TextDecoder().decode(bytes)+'\n';}
    for(const child of part.parts||[])visit(child,depth+1);
  };visit(payload||{},0);return out;
}
const field=(content:string,label:string)=>content.match(new RegExp('(?:^|\\n)\\s*(?:'+label+')\\s*:\\s*([^\\n]+)','i'))?.[1]?.trim()||'';
function vacancy(title:string,url:string,content:string,p:AlertPlatform,messageId:string,companyHint='',locationHint='',structured=false):Vacancy|null {
  const lines=content.split('\n').map(x=>x.trim()).filter(Boolean);title=field(content,'Job title|Title')||title.trim();if(!structured&&!role.test(title))return null;
  const location=field(content,'Location|Work location')||locationHint||lines.find(x=>/^(?:fully remote|remote|worldwide|anywhere in the world|APAC)(?:\s*[-–·,].*)?$/i.test(x))||'';
  const posting=field(content,'Posted|Posting date|Date posted');const date=/^\d{4}-\d{2}-\d{2}$/.test(posting)&&!isNaN(Date.parse(posting))&&new Date(posting).toISOString().slice(0,10)===posting?posting:'';
  const salaryText=field(content,'Salary');const pay=salaryText.match(/^(USD|SGD|EUR|GBP|AUD|MMK)\s*([\d,]+)(?:\s*[-–]\s*([\d,]+))?\s*(?:per|\/)\s*(year|annum|month|hour)\b/i);
  const salary=pay?{min:Number(pay[2].replace(/,/g,'')),max:pay[3]?Number(pay[3].replace(/,/g,'')):null,currency:pay[1].toUpperCase(),period:/year|annum/i.test(pay[4])?'Yearly':/month/i.test(pay[4])?'Monthly':'Hourly'}:undefined;
  const email=field(content,'Recruiter email|Contact email');const name=field(content,'Recruiter name|Recruiter');
  return {id:platformIdentity(url,p),title:title.slice(0,2000),company:(field(content,'Company|Employer')||companyHint||'Unknown employer (email alert)').slice(0,2000),location,description:content.trim().slice(0,16000)||title,sourceUrl:url,applicationUrl:url,postedDate:date,employment:'',remote:/\b(?:fully remote|100% remote|remote|home[ -]based)\b/i.test(location+' '+content)&&!/(?:not remote|no remote)/i.test(content),email:{salary:salary&&salary.min<=1e10&&(salary.max===null||salary.max>=salary.min&&salary.max<=1e10)?salary:undefined,platform:p.name,messageUrl:`https://mail.google.com/mail/u/0/#all/${messageId}`,recruiterName:name.slice(0,2000),recruiterEmail:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:''}};
}
export function parseAlert(message:any,p:AlertPlatform):{jobs:Vacancy[];failures:number} {
  const bodies=bodyParts(message.payload);const jobs:Vacancy[]=[];let failures=0;const seen=new Set<string>();
  const add=(v:Vacancy|null)=>{if(v&&!seen.has(v.id)){seen.add(v.id);jobs.push(v);}};
  if(bodies.html){const root=parseFragment(bodies.html);const nodes=walk(root);const anchors=nodes.filter(n=>n.nodeName==='a'&&alertUrl(attr(n,'href'),p));
    if(anchors.length>200)throw new Error('Too many alert links');
    const unresolved=new Set<string>();for(const a of anchors){const url=alertUrl(attr(a,'href'),p);let card=a;
      // A recommendation heading links to the seed role, not an advertised job card.
      if(p.name==='LinkedIn'&&/^Jobs similar to\b/i.test(plain(text(a))))continue;
      // Do not mix multiple vacancies or copy the entire email into each job.
      for(let parent=a.parentNode;parent&&parent!==root;parent=parent.parentNode){const links=new Set(walk(parent).filter(n=>n.nodeName==='a').map(n=>alertUrl(attr(n,'href'),p)).filter(Boolean));if(links.size!==1||text(parent).length>16000)break;card=parent;}
      const children=walk(card);const hint=(re:RegExp)=>children.filter(n=>re.test(attr(n,'class'))).map(n=>plain(text(n))).find(Boolean)||'';
      if(p.name==='LinkedIn'){
        const heading=children.find(n=>(/\btext-color-brand\b/.test(attr(n,'class'))||/\bfont-bold\b/.test(attr(n,'class'))&&/\btext-system-blue-50\b/.test(attr(n,'class')))&&plain(text(n)));
        const metadata=children.find(n=>n.nodeName==='p'&&/\btext-system-gray-100\b/.test(attr(n,'class'))&&plain(text(n)).includes(' · '));
        if(heading&&metadata){const label=plain(text(metadata));const divider=label.indexOf(' · ');const title=plain(text(heading)),company=label.slice(0,divider),location=label.slice(divider+3);
          const salary=children.find(n=>n.nodeName==='p'&&/\btext-system-gray-70\b/.test(attr(n,'class'))&&/\/\s*(?:year|month|hour)\b/i.test(plain(text(n))));
          const summary=`Title: ${title}\nCompany: ${company}\nLocation: ${location}${salary?'\nSalary: '+plain(text(salary)):''}`;
          add(vacancy(title,url,summary,p,message.id,company,location,true));continue;
        }
      }
      const content=text(card).replace(/\r/g,'');const title=plain(text(a))||field(content,'Title|Job title');const v=vacancy(title,url,content,p,message.id,hint(/\b(?:company|employer)(?:[-_ ]|$)/i),hint(/\b(?:location)(?:[-_ ]|$)/i));if(v)add(v);else unresolved.add(url);
    }
    failures+=[...unresolved].filter(url=>!jobs.some(j=>j.applicationUrl===url)).length;
  }
  if(!jobs.length&&bodies.plain){const blocks=bodies.plain.replace(/\r/g,'').split(/\n\s*\n/);for(const block of blocks){const links=[...block.matchAll(/https:\/\/[^\s<>"']+/g)].map(m=>alertUrl(m[0],p)).filter(Boolean);if(new Set(links).size>1){failures++;continue;}for(const url of links){const title=field(block,'Title|Job title')||block.split('\n').find(x=>role.test(x)&&!x.startsWith('http'))||'';add(vacancy(title,url,block,p,message.id));}}}
  if(!jobs.length)failures++;return {jobs,failures};
}
