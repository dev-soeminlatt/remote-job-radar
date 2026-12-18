import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
const profilePath=resolve('private/profile.json');
let profile;
try { profile=JSON.parse(await readFile(profilePath,'utf8')); }
catch { console.error('Missing private/profile.json. See README for private candidate setup. No profile was invented.');process.exit(1); }
if(!Array.isArray(profile.skills)||!Array.isArray(profile.resumes)) throw new Error('Invalid profile');
await mkdir('.local',{recursive:true});
function wrangler(args) { const r=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...args],{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});if(r.status!==0) process.exit(r.status||1); }
wrangler(['d1','migrations','apply','radar-local','--local','--persist-to','.local/state']);
const refresh=process.argv.includes('--refresh-profile');
if(refresh)for(const resume of profile.resumes){
  const file=resolve('references',resume.filename);
  if(!file.startsWith(resolve('references')+sep)||createHash('sha256').update(await readFile(file)).digest('hex')!==resume.sha256.toLowerCase())throw new Error('Resume reference checksum mismatch; profile not refreshed');
}
const sql=refresh?`BEGIN TRANSACTION; UPDATE profile SET data='${JSON.stringify(profile).replaceAll("'","''")}' WHERE id=1; UPDATE meta SET generation=generation+1 WHERE id=1; COMMIT;`:`INSERT OR IGNORE INTO profile(id,data) VALUES (1,'${JSON.stringify(profile).replaceAll("'","''")}');`;
await writeFile('.local/profile-init.sql',sql);
wrangler(['d1','execute','radar-local','--local','--persist-to','.local/state','--file','.local/profile-init.sql']);
console.log(refresh?'Private profile refreshed after resume checksum validation. Jobs and history preserved.':'Local database ready. Existing profile and jobs preserved. Run npm run dev.');
