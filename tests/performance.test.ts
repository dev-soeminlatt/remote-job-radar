import test from 'node:test';import assert from 'node:assert/strict';import {performance} from 'node:perf_hooks';
import {createTestRuntime,syntheticProfile} from './harness';import {emptyJob} from '../shared/model';import {evaluate} from '../shared/domain';
test('5,000 synthetic jobs: local list, filter and complete backup restoration',async()=>{
  const {mf,db}=await createTestRuntime();
  try {
    const jobs=Array.from({length:5000},(_,i)=>{
      const raw={...emptyJob(),id:`synthetic-${i}`,revision:1,title:`SAMPLE Java Developer ${i}`,company:`Synthetic company ${i%50}`,description:'Synthetic performance fixture only.',source:'Synthetic',url:`https://example.com/performance/${i}`,sample:true,createdAt:'2026-11-27T00:00:00.000Z',updatedAt:'2026-11-27T00:00:00.000Z'};
      return {...raw,evaluation:evaluate(raw,syntheticProfile)};
    });
    // Small batches avoid D1's individual value limits.
    for(let start=0;start<jobs.length;start+=50)await db.prepare("INSERT INTO jobs SELECT json_extract(value,'$.id'),1,json_extract(value,'$.url'),NULL,value FROM json_each(?)").bind(JSON.stringify(jobs.slice(start,start+50))).run();
    const start=performance.now();const response=await mf.dispatchFetch('http://127.0.0.1:8787/api/jobs');const result=await response.json() as typeof jobs;const listMs=performance.now()-start;
    assert.equal(result.length,5000);const filterStart=performance.now();const filtered=result.filter(j=>j.title.toLowerCase().includes('developer')&&j.company==='Synthetic company 1').sort((a,b)=>a.title.localeCompare(b.title));const filterMs=performance.now()-filterStart;assert.equal(filtered.length,100);
    console.log(`PERFORMANCE: list+decode ${listMs.toFixed(1)} ms; filter+sort ${filterMs.toFixed(1)} ms; ${result.length} jobs`);
    const snapshot=await (await mf.dispatchFetch('http://127.0.0.1:8787/api/backup')).json() as any;
    const restore=await mf.dispatchFetch('http://127.0.0.1:8787/api/restore',{method:'POST',headers:{Origin:'http://127.0.0.1:4200','X-Radar-Local':'1','Content-Type':'application/json'},body:JSON.stringify({backup:snapshot.backup,expectedGeneration:snapshot.generation})});
    assert.equal(restore.status,200,await restore.text());assert.equal((await db.prepare('SELECT count(*) as n FROM jobs').first<any>()).n,5000);
    const recovered=await (await mf.dispatchFetch('http://127.0.0.1:8787/api/recovery')).json() as any;assert.equal(recovered.jobs.length,5000);assert.equal(recovered.checksum.length,64);
  }finally{await mf.dispose();}
});
