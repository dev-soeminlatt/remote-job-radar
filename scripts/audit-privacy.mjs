import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const forbidden=/(?:^|\/)(?:private|references|backups|\.local|\.wrangler|node_modules|dist|test-results|playwright-report|coverage)(?:\/|$)|(?:^|\/)\.env(?:\.|$)|(?:^|\/)\.dev\.vars(?:\.|$)|wrangler\.production\.jsonc$|\.(?:sqlite(?:-.*)?|db(?:-.*)?|log|pem|key|p12|pfx|pdf)$/i;
const credential=/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY|AIza[\w-]{30,}|gh[pousr]_[\w]{30,}|github_pat_[\w]{30,}|ya29\.[\w.-]{20,}|GOCSPX-[\w-]{20,}/;
let count=0;
for(const revision of git('rev-list','--all').split('\n').filter(Boolean)){
  const files=git('ls-tree','-r','--name-only',revision).split('\n').filter(Boolean);
  for(const file of files){
    if(forbidden.test(file)&&!['.env.example','.dev.vars.example'].includes(file))throw Error('Private/generated path in history: '+file);
    if(/\.(png|jpg|jpeg|webp)$/i.test(file))continue; // Review images visually as well.
    if(credential.test(git('show',`${revision}:${file}`)))throw Error('Credential-shaped content in history: '+file);
  }
  count+=files.length;
}
for(const file of git('ls-files').split('\n').filter(Boolean)){
  if(!/\.(png|jpg|jpeg|webp)$/i.test(file)&&credential.test(readFileSync(file,'utf8')))throw Error('Credential-shaped content in working tree: '+file);
}
console.log(`Privacy guard passed for ${count} historical file entries. Manual review is still required for personal content and screenshots.`);
