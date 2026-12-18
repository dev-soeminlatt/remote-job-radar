import {readFile,writeFile,chmod} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
const file=resolve(process.argv[2]||'private/google-oauth.json');
const data=JSON.parse(await readFile(file,'utf8'));const client=data.web;
if(!client?.client_id||!client?.client_secret)throw new Error('Use a downloaded Web application OAuth client JSON. See GMAIL_SETUP.md.');
const target=resolve('.dev.vars');let previous='';try{previous=await readFile(target,'utf8');}catch{}
const existing=previous.match(/^GMAIL_ENCRYPTION_KEY="?([^"\r\n]+)"?$/m)?.[1];
if(!previous)await writeFile(target,'',{mode:0o600});
if(process.platform==='win32'){
  execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    '$taskIdentity=[System.Security.Principal.WindowsIdentity]::GetCurrent().User; foreach($taskPath in @($env:RADAR_ENV_PATH,$env:RADAR_CREDENTIAL_PATH)) { $taskAcl=New-Object System.Security.AccessControl.FileSecurity; $taskAcl.SetOwner($taskIdentity); $taskAcl.SetAccessRuleProtection($true,$false); $taskRule=New-Object System.Security.AccessControl.FileSystemAccessRule($taskIdentity,"FullControl","Allow"); $taskAcl.AddAccessRule($taskRule); Set-Acl -LiteralPath $taskPath -AclObject $taskAcl -ErrorAction Stop }'],
    {stdio:'ignore',env:{...process.env,RADAR_ENV_PATH:target,RADAR_CREDENTIAL_PATH:file}});
}else{await chmod(target,0o600);await chmod(file,0o600);}
const other=previous.split(/\r?\n/).filter(line=>!/^GMAIL_(?:CLIENT_ID|CLIENT_SECRET|ENCRYPTION_KEY)=/.test(line)).join('\n').trim();
await writeFile(target,other+'\n'+Object.entries({GMAIL_CLIENT_ID:client.client_id,GMAIL_CLIENT_SECRET:client.client_secret,GMAIL_ENCRYPTION_KEY:existing||randomBytes(32).toString('base64url')}).map(([k,v])=>`${k}=${JSON.stringify(v)}`).join('\n')+'\n',{mode:0o600});
console.log('Local OAuth credentials configured with restricted file permissions. Restart npm run dev. No Gmail access performed.');
