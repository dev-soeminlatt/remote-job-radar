import {test,expect} from '@playwright/test';
test('source settings → Scan Now → imported job → manual review → persistence',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'Auto-Scan & Sources',exact:false}).click();
  await expect(page.getByRole('heading',{name:'Auto-Scan & Sources',exact:true}).last()).toBeVisible();
  await expect(page.getByRole('checkbox',{name:'We Work Remotely',exact:true})).toBeDisabled();const selectionSaved=page.waitForResponse(r=>r.url().endsWith('/api/discovery')&&r.request().method()==='PUT');await page.getByRole('checkbox',{name:'Jobicy',exact:true}).check();expect((await selectionSaved).ok()).toBe(true);
  await expect(page.getByRole('button',{name:'Save discovery settings',exact:true})).toBeEnabled();await page.getByLabel('Search keywords (comma separated)').fill('Java, Spring Boot');
  const settingsSaved=page.waitForResponse(r=>r.url().endsWith('/api/discovery')&&r.request().method()==='PUT');await page.getByRole('button',{name:'Save discovery settings',exact:true}).click();expect((await (await settingsSaved).json()).keywords).toEqual(['Java','Spring Boot']);await expect(page.getByText('Discovery settings saved locally.')).toBeVisible();
  await page.getByRole('button',{name:'Scan Selected Sources',exact:true}).click();await expect(page.getByText('1 newly discovered', {exact:false})).toBeVisible();await expect(page.getByRole('button',{name:'Scan Selected Sources',exact:true})).toBeEnabled();
  await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'test-results/sources-mobile.png',fullPage:true});
  await page.setViewportSize({width:1280,height:900});await page.getByRole('button',{name:'All jobs',exact:false}).click();await page.getByRole('button',{name:'Senior Java Engineer',exact:true}).click();
  await expect(page.getByRole('dialog').getByText('Eligibility Unknown',{exact:true}).first()).toBeVisible();await expect(page.getByText('Automatic skill suggestions need review.',{exact:false})).toBeVisible();await expect(page.getByRole('link',{name:'Jobicy',exact:true})).toHaveAttribute('href','https://example.com/discovery-browser');
  await page.getByRole('button',{name:'Close details',exact:true}).click();await page.reload();await page.getByRole('button',{name:'Auto-Scan & Sources',exact:false}).click();await expect(page.getByLabel('Search keywords (comma separated)')).toHaveValue('Java, Spring Boot');await expect(page.getByText('1 newly discovered',{exact:false})).toBeVisible();
});

test('Gmail stays disconnected; label and platform settings persist without mailbox access',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'Auto-Scan & Sources',exact:false}).click();
  await page.getByText('Gmail settings (optional)',{exact:true}).click();
  const gmail=page.getByRole('region',{name:'Gmail Job Alerts',exact:true});
  await expect(gmail.getByText('Disconnected',{exact:false})).toBeVisible();
  await expect(gmail.getByRole('button',{name:'Scan Gmail Now',exact:true})).toBeDisabled();
  await expect(gmail.getByRole('button',{name:'Authorize Gmail with Google',exact:true})).toBeDisabled();
  await gmail.getByLabel('Gmail label',{exact:true}).fill('SAMPLE JobRadar');await gmail.getByRole('button',{name:'Save Gmail settings',exact:true}).click();
  await expect(gmail.getByText('Gmail settings saved locally.')).toBeVisible();await page.reload();await page.getByRole('button',{name:'Auto-Scan & Sources',exact:false}).click();await page.getByText('Gmail settings (optional)',{exact:true}).click();await expect(gmail.getByLabel('Gmail label',{exact:true})).toHaveValue('SAMPLE JobRadar');
  await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});


test('manual portal workflow and independent discovery filters',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Auto-Scan & Sources',exact:false}).click();await page.getByText('Manual Job Search',{exact:true}).click();
 await page.getByRole('button',{name:'Select Verified Sources',exact:true}).click();await page.getByRole('button',{name:'Select Verified Sources',exact:true}).click();await expect(page.getByRole('checkbox',{name:'Jobicy',exact:true})).toBeChecked();await expect(page.getByRole('checkbox',{name:'Remotive',exact:true})).toBeChecked();
 await page.getByLabel('Manual search keywords').fill('Spring Boot');await page.getByLabel('Manual search market').fill('Singapore');
 await expect(page.getByRole('link',{name:'Open LinkedIn',exact:true})).toHaveAttribute('href',/linkedin.com/);
 await page.getByRole('button',{name:'Add job from LinkedIn',exact:true}).click();await expect(page.locator('input[name="source"]')).toHaveValue('LinkedIn');await expect(page.locator('input[name="url"]')).toHaveValue('');await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('button',{name:'All jobs',exact:false}).click();await expect(page.getByRole('combobox',{name:'Seniority',exact:true})).toBeVisible();await expect(page.getByRole('combobox',{name:'Technology',exact:true})).toBeVisible();
});

test('selections persist and one failed request does not stop the next selected source',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Auto-Scan & Sources',exact:false}).click();
 await page.getByRole('button',{name:'Clear Selection',exact:true}).click();await expect(page.getByText('Discovery settings saved locally.',{exact:true})).toBeVisible();
 const wwr=page.getByRole('checkbox',{name:'Himalayas',exact:true}),remotive=page.getByRole('checkbox',{name:'Remotive',exact:true});await wwr.check();await remotive.check();
 await expect(page.getByRole('button',{name:'Save discovery settings',exact:true})).toBeEnabled();await page.reload();await page.getByRole('button',{name:'Auto-Scan & Sources',exact:false}).click();await expect(wwr).toBeChecked();await expect(remotive).toBeChecked();
 const seen:string[]=[];await page.route('**/api/discovery/scan',async route=>{const id=route.request().postDataJSON().sourceId;seen.push(id);if(id==='himalayas')await route.abort('timedout');else await route.fulfill({json:{status:'success',imported:0}});});
 await page.getByRole('button',{name:'Scan Selected Sources',exact:true}).click();await expect(page.getByText('Finished 1 source scan(s). Results and failures are shown below.',{exact:true})).toBeVisible();expect(seen).toEqual(['himalayas','remotive']);await expect(page.getByText('Failed to fetch',{exact:true})).toBeVisible();
});

