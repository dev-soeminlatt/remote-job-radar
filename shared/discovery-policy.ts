import type {Job} from './model';

export const exclusionReasons=['WWR excluded','Onsite','Hybrid / office attendance','Relocation required','Myanmar excluded','Remote not established','Older than 90 days','Unknown Posted Date','Future posted date','Closed / expired'] as const;
export type ExclusionReason=typeof exclusionReasons[number];
export function workRestriction(text:string):ExclusionReason|'' {
  if(/\b(?:hybrid (?:role|position|schedule|work|working)|(?:must|required to|expected to) (?:attend|work (?:from|in)|come (?:in)?to) (?:the |an? |our )?office|\d+ days? (?:per week |a week )?in (?:the )?office|mandatory office attendance)\b/i.test(text))return 'Hybrid / office attendance';
  if(/\b(?:on[ -]?site (?:role|position|work)|(?:must|required to) work on[ -]?site)\b/i.test(text))return 'Onsite';
  if(/\b(?:must relocate|(?:relocation|relocating) (?:is )?(?:required|mandatory)|required to relocate)\b/i.test(text))return 'Relocation required';
  if(/\b(?:except|excluding|not (?:available|open) (?:in|to))\s+(?:applicants (?:in|from)\s+)?(?:Myanmar|Burma)\b/i.test(text))return 'Myanmar excluded';
  if(/\b(?:must|only|need to|required to)\s+(?:be\s+)?(?:based|reside|located|live|authorized to work)\s+(?:in\s+)?(?:the\s+)?(?:United States|USA|US|Canada|United Kingdom|UK|Europe|EU|Australia|Singapore)\b/i.test(text))return 'Myanmar excluded';
  return '';
}
type Candidate=Pick<Job,'source'|'sourceUrl'|'url'|'remoteScope'|'remoteEvidence'|'description'|'location'|'postedDate'> & Partial<Pick<Job,'archived'|'vacancyClosed'|'sourceExpiresAt'>>;
export function discoveryExclusion(j:Candidate,now=Date.now()):ExclusionReason|'' {
  if(/^(?:We Work Remotely|WWR)(?:$|\s*\/)/i.test(j.source)||[j.sourceUrl,j.url].some(u=>{try{return /(^|\.)weworkremotely\.com$/i.test(new URL(u).hostname);}catch{return false;}}))return 'WWR excluded';
  if(j.remoteScope==='On-site')return 'Onsite';
  if(j.remoteScope==='Hybrid'||/\bhybrid\b/i.test(j.location))return 'Hybrid / office attendance';
  if(j.remoteScope==='Relocation')return 'Relocation required';
  if(j.remoteScope==='Restricted elsewhere'||/Listed hiring geography does not include Myanmar|Explicit Myanmar exclusion|Myanmar excluded/i.test(j.remoteEvidence))return 'Myanmar excluded';
  const restriction=workRestriction(j.location+'\n'+j.description+'\n'+j.remoteEvidence);if(restriction)return restriction;
  if(/Fully remote work is not established/i.test(j.remoteEvidence)||!['Worldwide','Myanmar','APAC','International contractor'].includes(j.remoteScope)&&!(/\bremote\b|home[ -]based/i.test(j.location)||/Confirm Myanmar eligibility with the employer|fully remote|100% remote/i.test(j.remoteEvidence+' '+j.description)))return 'Remote not established';
  if(j.archived||j.vacancyClosed||j.sourceExpiresAt&&Date.parse(j.sourceExpiresAt)<now)return 'Closed / expired';
  // Dates have day precision. Compare UTC calendar days; never substitute import/discovery dates.
  const posted=Date.parse(j.postedDate+'T00:00:00Z'),today=Math.floor(now/86400000)*86400000;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(j.postedDate)||!Number.isFinite(posted))return 'Unknown Posted Date';
  if(posted>today)return 'Future posted date';
  return today-posted>90*86400000?'Older than 90 days':'';
}
export function discoveryView(j:Job,view:string,now=Date.now()) {
  if(view==='Saved records')return true;
  if(view==='Closed / archived')return j.archived||j.vacancyClosed||j.status==='Closed';
  if(j.archived)return false;
  if(['Overview','All jobs','Newly discovered','High priority','Manual review','Unknown Posted Date'].includes(view)){
    const reason=discoveryExclusion(j,now);
    if(view==='Unknown Posted Date')return reason==='Unknown Posted Date';
    if(reason)return false;
  }
  if(view==='Overview'||view==='All jobs')return true;
  if(view==='High priority')return j.evaluation.highPriority&&!['Closed','Rejected'].includes(j.status);
  if(view==='Manual review')return j.importReview||!!j.duplicateReview||['Unclear','Potentially eligible'].includes(j.evaluation.eligibility)||j.evaluation.gaps.length>0||j.evaluation.coverage<70||j.evaluation.score===null;
  if(view==='Newly discovered')return now-Date.parse(j.createdAt)<7*86400000;
  return j.status===view;
}
