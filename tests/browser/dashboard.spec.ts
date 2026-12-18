import {resolve} from 'node:path';
import {test,expect} from '@playwright/test';
test('manual job lifecycle, filtering, responsive layout and recovery UI',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await expect(page.getByRole('heading',{name:'Your opportunity radar'})).toBeVisible();
  await page.getByRole('button',{name:'＋ Add job',exact:true}).click();
  await page.getByLabel('Job title *',{exact:true}).fill('SAMPLE browser Java role');
  await page.getByLabel('Company *',{exact:true}).fill('SAMPLE Browser Company');
  await page.getByLabel('Description / evidence *').fill('SYNTHETIC: worldwide Java developer role.');
  await page.getByLabel('Posted date',{exact:true}).fill(new Date().toISOString().slice(0,10));
  await page.getByLabel('Original application URL').fill('https://example.com/browser-job');
  await page.getByLabel('Explicit hiring scope').selectOption('Worldwide');
  await page.getByLabel('Source quote / geography evidence').fill('SYNTHETIC worldwide hiring');
  await page.getByRole('button',{name:'＋ Add requirement',exact:true}).click();
  await page.getByLabel('Skill',{exact:true}).fill('Java');
  await page.getByLabel('Personal notes',{exact:true}).fill('Browser test note');
  await page.getByRole('button',{name:'Save job',exact:true}).click();
  await expect(page.getByRole('heading',{name:'SAMPLE browser Java role',exact:true})).toBeVisible();
  await expect(page.getByText('Browser test note',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Edit job',exact:true}).click();
  await page.locator('select[name="status"]').selectOption('Applied');
  await page.getByLabel('Actual application date').fill('2026-11-27');
  await page.getByRole('combobox',{name:'Resume version',exact:true}).selectOption('Senior Java Full Stack Developer');
  await page.getByLabel('History note (required for status changes)').fill('Manually applied in synthetic test');
  await page.getByRole('button',{name:'Save job',exact:true}).click();
  await expect(page.getByText('Manually applied in synthetic test',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Close details',exact:true}).click();
  await page.reload();await expect(page.getByRole('button',{name:'SAMPLE browser Java role',exact:true})).toBeVisible();
  await page.getByRole('searchbox').fill('no match');await expect(page.getByRole('heading',{name:'No jobs match these filters'})).toBeVisible();
  await page.getByRole('button',{name:'Reset filters',exact:true}).click();
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Add sample data',exact:true}).click();
  await expect(page.getByText('Added 4 sample jobs.',{exact:false})).toBeVisible();
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'test-results/dashboard-desktop.png',fullPage:true});
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/dashboard-mobile.png',fullPage:true});
  const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'↓ Export backup'}).click();const download=await downloadPromise;const backupPath=await download.path();expect(backupPath).toBeTruthy();
  await page.getByLabel('Choose backup file').setInputFiles(backupPath!);await expect(page.getByRole('heading',{name:'Restore preview'})).toBeVisible();
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Replace and restore'}).click();await expect(page.getByText('Backup restored.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'SAMPLE browser Java role',exact:true}).click();
  page.once('dialog',d=>d.accept('SAMPLE browser Java role'));await page.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(page.getByRole('button',{name:'SAMPLE browser Java role',exact:true})).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('private files cannot be fetched; dialog traps keyboard focus',async({page,request})=>{
  for(const path of ['/references/resume.pdf','/references/role-radar-dashboard.png.jpeg','/private/profile.json','/@fs/'+resolve('references/resume.pdf').replaceAll('\\','/'),'/@fs/'+resolve('private/profile.json').replaceAll('\\','/')]){
    const response=await request.get(path);const content=await response.body();
    expect(content.subarray(0,4).toString()).not.toBe('%PDF');
    expect(content.toString()).not.toContain('private-profile-canary');
    expect(response.headers()['content-type']||'').not.toMatch(/application\/pdf|image\//);
  }
  await page.goto('/');await page.getByRole('button',{name:'＋ Add job',exact:true}).click();
  const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
  await expect(page.getByRole('button',{name:'Close editor'})).toBeFocused();
  await page.keyboard.press('Shift+Tab');await expect(page.getByRole('button',{name:'Cancel',exact:true})).toBeFocused();
  await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Close editor'})).toBeFocused();
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
});

test('5,000-job dashboard renders bounded rows and filters interactively',async({page,request})=>{
  const template=(await (await request.get('/api/jobs')).json())[0];
  const jobs=Array.from({length:5000},(_,i)=>({...template,postedDate:new Date().toISOString().slice(0,10),source:'SAMPLE',sourceUrl:'',url:'',remoteScope:'Worldwide',remoteEvidence:'SYNTHETIC worldwide remote',description:'SYNTHETIC Java',location:'Worldwide',id:`performance-${i}`,title:`SAMPLE performance job ${i}`,company:`SAMPLE Company ${i%50}`}));
  await page.route('**/api/jobs',route=>route.fulfill({json:jobs}));
  await page.goto('/');await expect(page.locator('.job-card')).toHaveCount(20);
  const start=Date.now();await page.getByRole('searchbox').fill('SAMPLE performance job 4999');await expect(page.locator('.job-card')).toHaveCount(1);const elapsed=Date.now()-start;
  console.log(`BROWSER PERFORMANCE: filter+render ${elapsed} ms for 5,000 jobs`);
  expect(elapsed).toBeLessThan(500);
  await page.getByRole('button',{name:'Reset filters',exact:true}).click();await expect(page.locator('.job-card')).toHaveCount(20);
});
