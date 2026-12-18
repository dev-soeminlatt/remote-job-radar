export interface AlertPlatform {name:string;domains:string[];enabled:boolean;}
export interface GmailRun {at:string;status:string;processed:number;imported:number;duplicates:number;parsingFailures:number;skipped:number;error:string;}
export interface GmailState {label:string;platforms:AlertPlatform[];processed:string[];cursor:string;lastSuccess:string;runs:GmailRun[];}
export const defaultGmail=():GmailState=>({label:'JobRadar',platforms:[['LinkedIn','linkedin.com'],['JobStreet','jobstreet.com,jobstreet.com.sg,jobstreet.com.my'],['JobsDB','jobsdb.com'],['Indeed','indeed.com,indeedemail.com'],['Foundit','foundit.in,foundit.sg,foundit.my,foundit.com'],['SEEK','seek.com.au,seek.co.nz']].map(([name,domains])=>({name,domains:domains.split(','),enabled:true})),processed:[],cursor:'',lastSuccess:'',runs:[]});
export function gmailSettings(value:any):Pick<GmailState,'label'|'platforms'> {
  if(!value||typeof value.label!=='string'||!value.label.trim()||value.label.length>100||/[\x00-\x1f]/.test(value.label)||!Array.isArray(value.platforms)||value.platforms.length>20)throw new Error('Enter a label and at most 20 platforms');
  const names=new Set<string>();const platforms=value.platforms.map((p:any)=>{if(!p||typeof p.name!=='string'||!p.name.trim()||p.name.length>60||names.has(p.name)||typeof p.enabled!=='boolean'||!Array.isArray(p.domains)||!p.domains.length||p.domains.length>10||p.domains.some((d:any)=>typeof d!=='string'||d.length>253||!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(d)))throw new Error('Invalid platform name or domains');names.add(p.name);return {name:p.name.trim(),domains:p.domains.map((d:string)=>d.toLowerCase()),enabled:p.enabled};});return {label:value.label.trim(),platforms};
}
export function validateGmail(value:GmailState|undefined):GmailState {
  if(!value)return defaultGmail();const settings=gmailSettings(value);
  if(!Array.isArray(value.processed)||value.processed.length>10000||value.processed.some(x=>typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x))||typeof value.cursor!=='string'||value.cursor.length>4000||typeof value.lastSuccess!=='string'||value.lastSuccess&&isNaN(Date.parse(value.lastSuccess))||!Array.isArray(value.runs)||value.runs.length>100)throw new Error('Invalid Gmail backup state');
  for(const r of value.runs)if(!r||!['success','partial','failed'].includes(r.status)||typeof r.at!=='string'||isNaN(Date.parse(r.at))||typeof r.error!=='string'||r.error.length>1000||['processed','imported','duplicates','parsingFailures','skipped'].some(k=>!Number.isInteger((r as any)[k])||(r as any)[k]<0))throw new Error('Invalid Gmail history');
  return {...settings,processed:[...new Set(value.processed)],cursor:value.cursor,lastSuccess:value.lastSuccess,runs:value.runs};
}
