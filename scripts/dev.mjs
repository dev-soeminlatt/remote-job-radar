import {spawn} from 'node:child_process';
const env={...process.env,WRANGLER_SEND_METRICS:'false',NG_CLI_ANALYTICS:'false'};
const children=[
  spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--log-level','warn','--local','--ip','127.0.0.1','--port','8787','--persist-to','.local/state'],{stdio:'inherit',env}),
  spawn(process.execPath,['node_modules/@angular/cli/bin/ng.js','serve','--host','127.0.0.1','--port','4200'],{stdio:'inherit',env})
];
let stopping=false;
function stop(code=0) { if(stopping)return;stopping=true;for(const p of children)p.kill();process.exitCode=code; }
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
for(const p of children)p.on('exit',code=>stop(code||0));
