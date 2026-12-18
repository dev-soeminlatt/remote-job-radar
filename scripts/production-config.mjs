import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import assert from 'node:assert/strict';
export async function productionConfig() {
  const parsed=ts.parseConfigFileTextToJson('wrangler.production.jsonc',await readFile('wrangler.production.jsonc','utf8'));
  assert.ok(!parsed.error,'Invalid production JSONC');const c=parsed.config;
  assert.equal(c.main,'worker/index.ts');assert.equal(c.name,'remote-job-radar-private');assert.match(c.account_id,/^[a-f0-9]{32}$/);assert.match(c.vars.PUBLIC_ORIGIN,/^https:\/\/remote-job-radar-private\.[a-z0-9-]+\.workers\.dev$/);assert.match(c.vars.ACCESS_ISSUER,/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/);assert.match(c.vars.ACCESS_AUDIENCE,/^[a-f0-9]{64}$/);assert.equal(c.workers_dev,true);assert.equal(c.preview_urls,false);assert.equal(c.upload_source_maps,false);assert.equal(c.observability?.enabled,false);
  assert.equal(c.vars.LOCAL_ONLY,'false');assert.equal(c.vars.CRON_ENABLED,'false','Release packaging requires Cron disabled');assert.equal(c.vars.GMAIL_ENABLED,'false','Initial packaging requires Gmail disabled');
  assert.equal(c.assets.directory,'dist/radar/browser');assert.equal(c.assets.binding,'ASSETS');assert.equal(c.assets.run_worker_first,true);assert.equal(c.assets.not_found_handling,'single-page-application');
  assert.equal(c.d1_databases.length,1);assert.equal(c.d1_databases[0].binding,'DB');assert.equal(c.d1_databases[0].migrations_dir,'migrations');
  assert.match(c.d1_databases[0].database_id,/^[a-f0-9-]{36}$/i);assert.deepEqual(c.triggers.crons,['* * * * *']);
  assert.deepEqual(Object.keys(c.vars).sort(),['ACCESS_AUDIENCE','ACCESS_ISSUER','CRON_ENABLED','GMAIL_ENABLED','LOCAL_ONLY','PUBLIC_ORIGIN'].sort(),'Unexpected variables: never embed secrets');
  return c;
}
