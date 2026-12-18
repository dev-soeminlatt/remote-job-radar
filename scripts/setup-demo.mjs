import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
// Never overwrite a candidate profile, including on repeated setup.
const example=await readFile('examples/profile.example.json','utf8');
await mkdir('private',{recursive:true});
try {await writeFile('private/profile.json',example,{flag:'wx'});}
catch(error){if(error.code!=='EEXIST')throw error;console.log('Existing private profile preserved.');}
const result=spawnSync(process.execPath,['scripts/setup.mjs'],{stdio:'inherit'});
process.exit(result.status??1);
