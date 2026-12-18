import {AccessError,accessConfiguration} from './security';
import type {GmailEnv} from './gmail';

export function validateProduction(env:GmailEnv) {
  if(env.LOCAL_ONLY!=='false')return;
  accessConfiguration(env);
  if(!env.DB?.prepare||!env.ASSETS?.fetch)throw new AccessError(503,'Production bindings unavailable');
  for(const flag of [env.CRON_ENABLED,env.GMAIL_ENABLED])if(flag!==undefined&&!['true','false'].includes(flag))throw new AccessError(503,'Invalid production feature configuration');
  if(env.GMAIL_ENABLED==='true') {
    let validKey=false;
    try{validKey=!!env.GMAIL_ENCRYPTION_KEY&&/^[A-Za-z0-9_-]{43}$/.test(env.GMAIL_ENCRYPTION_KEY)&&atob(env.GMAIL_ENCRYPTION_KEY.replace(/-/g,'+').replace(/_/g,'/')).length===32;}catch{}
    if(!env.GMAIL_CLIENT_ID?.trim()||!env.GMAIL_CLIENT_SECRET?.trim()||!validKey)throw new AccessError(503,'Production Gmail secrets unavailable');
  }
}
