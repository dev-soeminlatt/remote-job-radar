import {createRequire} from 'node:module';
const {MockAgent}=createRequire(import.meta.resolve('miniflare'))('undici');
import {Miniflare} from 'miniflare';import {build} from 'esbuild';import {readFile,readdir} from 'node:fs/promises';
export const syntheticProfile={version:'synthetic-test-v1',source:'Synthetic test fixture — not candidate data',years:9,remoteYears:7,skills:['Java','Spring Boot','Angular','REST APIs','PostgreSQL','CI/CD'],resumes:[{label:'Senior Java Full Stack Developer',filename:'sample-resume.pdf',sha256:'synthetic'}]};
export async function createTestRuntime(options:{port?:number;persist?:string;initialize?:boolean;jobicyFixture?:string}={}) {
  const result=await build({entryPoints:['worker/index.ts'],bundle:true,format:'esm',write:false,platform:'browser',target:'es2022'});
  const fetchMock=new MockAgent();fetchMock.disableNetConnect();if(options.jobicyFixture)fetchMock.get('https://jobicy.com').intercept({path:/\/api\//,method:'GET'}).reply(200,options.jobicyFixture).persist();
  const mf=new Miniflare({fetchMock,modules:true,script:result.outputFiles[0].text,compatibilityDate:'2026-01-01',d1Databases:{DB:'test-database'},bindings:{LOCAL_ONLY:'true'},host:'127.0.0.1',port:options.port||0,d1Persist:options.persist||false});
  await mf.ready;const db=await mf.getD1Database('DB');
  if(options.initialize!==false) {
    for(const file of (await readdir('migrations')).filter(f=>f.endsWith('.sql')).sort()){
      const schema=await readFile('migrations/'+file,'utf8');
      await db.batch(schema.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
    }
    await db.prepare('INSERT OR IGNORE INTO profile VALUES (1,?)').bind(JSON.stringify(syntheticProfile)).run();
  }
  return {mf,db};
}
