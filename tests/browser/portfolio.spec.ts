import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {sampleJobs} from '../../src/samples';
import {evaluate,validateJob} from '../../shared/domain';
import {syntheticProfile} from '../harness';

test('portfolio screenshots contain synthetic data only',async({page})=>{
  const now=new Date().toISOString();
  const jobs=sampleJobs().map((input,i)=>{
    const job=validateJob({...input,id:`portfolio-${i}`,revision:1,createdAt:now,updatedAt:now});
    return {...job,evaluation:evaluate(job,syntheticProfile)};
  });
  await page.route('**/api/jobs',route=>route.fulfill({json:jobs}));
  await page.route('**/api/profile',route=>route.fulfill({json:syntheticProfile}));
  await page.setViewportSize({width:1440,height:1080});
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Senior Java Full Stack Developer',exact:true})).toBeVisible();
  await mkdir('docs/screenshots',{recursive:true});
  await page.screenshot({path:'docs/screenshots/dashboard.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'docs/screenshots/mobile.png',fullPage:true});
});
