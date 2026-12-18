import {test,expect} from '@playwright/test';
import {emptyJob} from '../../shared/model';import {evaluate} from '../../shared/domain';import {syntheticProfile} from '../harness';
test('discovery hides WWR, incompatible work and old dates; unknown dates and saved records remain accessible',async({page})=>{
 const today=new Date().toISOString().slice(0,10),yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
 const rows=[{title:'SAMPLE newest',postedDate:today},{title:'SAMPLE yesterday',postedDate:yesterday},{title:'SAMPLE old applied',postedDate:'2020-01-01',status:'Applied'},{title:'SAMPLE unknown date',postedDate:''},{title:'SAMPLE WWR',source:'We Work Remotely'},{title:'SAMPLE hybrid',remoteScope:'Hybrid'},{title:'SAMPLE onsite',remoteScope:'On-site'},{title:'SAMPLE restricted',remoteScope:'Restricted elsewhere'}].map((patch,i)=>{const raw={...emptyJob(),id:'synthetic-policy-'+i,company:'SAMPLE',source:'Jobicy',remoteScope:'Worldwide',description:'SYNTHETIC Java',postedDate:today,createdAt:new Date().toISOString(),...patch} as any;return {...raw,evaluation:evaluate(raw,syntheticProfile)};});
 await page.route('**/api/jobs',r=>r.fulfill({json:rows}));await page.goto('/');
 await expect(page.locator('.job-card')).toHaveCount(2);await expect(page.locator('.job-card').first()).toContainText('SAMPLE newest');await expect(page.locator('.job-card').first()).toContainText('Eligibility Unknown');
 await page.getByRole('searchbox').fill('SAMPLE WWR');await expect(page.locator('.job-card')).toHaveCount(0);await page.getByRole('button',{name:'Reset filters',exact:true}).click();
 await page.getByRole('navigation',{name:'Dashboard views'}).getByRole('button',{name:/Unknown Posted Date/}).click();await expect(page.locator('.job-card')).toHaveCount(1);await expect(page.locator('.job-card')).toContainText('SAMPLE unknown date');
 await page.getByRole('navigation',{name:'Dashboard views'}).getByRole('button',{name:/Applied/}).click();await expect(page.locator('.job-card')).toContainText('SAMPLE old applied');
 await page.getByRole('navigation',{name:'Dashboard views'}).getByRole('button',{name:/Saved records/}).click();await expect(page.locator('.job-card')).toHaveCount(8);
});
