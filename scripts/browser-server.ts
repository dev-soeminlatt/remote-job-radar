import {spawn} from 'node:child_process';import {createTestRuntime} from '../tests/harness';
const {mf}=await createTestRuntime({port:8787,jobicyFixture:JSON.stringify({jobs:[{id:'browser-synthetic',jobTitle:'Senior Java Engineer',companyName:'SAMPLE Discovery Co',url:'https://example.com/discovery-browser',jobGeo:'APAC',jobDescription:'SYNTHETIC FIXTURE: Java and Spring Boot.',pubDate:new Date().toISOString().slice(0,10)}]})});
const ui=spawn(process.execPath,['node_modules/@angular/cli/bin/ng.js','serve','--host','127.0.0.1','--port','4200'],{stdio:'inherit',env:{...process.env,NG_CLI_ANALYTICS:'false'}});
async function stop(){ui.kill();await mf.dispose();process.exit();}process.on('SIGINT',stop);process.on('SIGTERM',stop);
