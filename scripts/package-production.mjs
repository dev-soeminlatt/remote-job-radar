import {build} from 'esbuild';
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {productionConfig} from './production-config.mjs';
import './check-production-assets.mjs';
await productionConfig();
// Offline packaging: esbuild only, no Wrangler account commands, dotenv loading or token lookup.
const result=await build({entryPoints:['worker/index.ts'],bundle:true,format:'esm',write:false,platform:'browser',target:'es2022',metafile:true,minify:true});
for(const input of Object.keys(result.metafile.inputs))assert.ok(/^(worker|shared|node_modules)\//.test(input.replaceAll('\\','/')),'Unexpected Worker input outside source/dependency allowlist');
const root='.local/production-packages';await mkdir(root,{recursive:true});
const {mkdtemp}=await import('node:fs/promises');const destination=await mkdtemp(root+'/package-');await mkdir(destination+'/assets');await mkdir(destination+'/migrations');
const files=[];
async function put(name,data){assert.ok(!/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|"(?:access_token|refresh_token)"\s*:\s*"[^"\s]+"|GOCSPX-[A-Za-z0-9_-]{10,}/.test(Buffer.from(data).toString('utf8')),'Possible credential literal in artifact');await writeFile(destination+'/'+name,data);files.push({name,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}
await put('worker.mjs',result.outputFiles[0].contents);
for(const name of await readdir('dist/radar/browser'))if(name!=='.assetsignore')await put('assets/'+name,await readFile('dist/radar/browser/'+name));
for(const name of (await readdir('migrations')).filter(n=>/^\d{4}_[a-z_]+\.sql$/.test(n)).sort())await put('migrations/'+name,await readFile('migrations/'+name));
await put('wrangler.production.template.jsonc',await readFile('wrangler.production.jsonc'));
await writeFile(destination+'/manifest.json',JSON.stringify({formatVersion:1,files,workerInputs:Object.keys(result.metafile.inputs),workerGzipBytes:gzipSync(result.outputFiles[0].contents).length,note:'Offline inspection package; config paths refer to the repository. Not a deployable resource configuration.'},null,2));
console.log(JSON.stringify({package:destination,files:files.length,workerBytes:result.outputFiles[0].contents.length,workerGzipBytes:gzipSync(result.outputFiles[0].contents).length,cloudOperations:0}));
