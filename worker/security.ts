import {createRemoteJWKSet,jwtVerify} from 'jose';

export interface SecurityEnv {
  LOCAL_ONLY?:string; PUBLIC_ORIGIN?:string; ACCESS_ISSUER?:string; ACCESS_AUDIENCE?:string; ACCESS_OWNER_EMAIL?:string;
  ASSETS?:Fetcher;
  CRON_ENABLED?:string; GMAIL_ENABLED?:string;
}
export class AccessError extends Error {constructor(public status:number,message:string){super(message);}}
const deny=(status:number,message:string):never=>{throw new AccessError(status,message);};
const localOrigins=new Set(['http://127.0.0.1:4200','http://localhost:4200','http://127.0.0.1:8787','http://localhost:8787']);
const keySets=new Map<string,ReturnType<typeof createRemoteJWKSet>>();
export function accessConfiguration(env:SecurityEnv) {
  productionOrigin(env);
  const issuer=env.ACCESS_ISSUER||'',audience=env.ACCESS_AUDIENCE||'',email=env.ACCESS_OWNER_EMAIL||'';
  if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)||!audience.trim()||!/^\S+@\S+\.\S+$/.test(email))deny(503,'Production security configuration unavailable');
  return {issuer,audience,email};
}
export function productionOrigin(env:SecurityEnv):string {
  const value=env.PUBLIC_ORIGIN||'';
  try{const u=new URL(value);if(u.protocol==='https:'&&u.origin===value&&!u.username&&!u.password&&(!u.hostname.endsWith('.workers.dev')||/^https:\/\/remote-job-radar-private\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.workers\.dev$/.test(value))&&!['localhost','127.0.0.1'].includes(u.hostname))return value;}catch{}
  return deny(503,'Production security configuration unavailable');
}
export async function authorize(request:Request,env:SecurityEnv):Promise<string> {
  const url=new URL(request.url);let origins:Set<string>;let owner='';
  if(env.LOCAL_ONLY==='true') {
    if(!localOrigins.has(url.origin))deny(403,'Local access only');
    origins=localOrigins;
  }else {
    if(env.LOCAL_ONLY!=='false')deny(503,'Security mode not configured');
    const origin=productionOrigin(env);
    if(url.origin!==origin)deny(403,'Host not allowed');
    const {issuer,audience,email}=accessConfiguration(env);
    const token=request.headers.get('Cf-Access-Jwt-Assertion');
    if(!token||token.length>16384)deny(401,'Authentication required');
    try {
      let keys=keySets.get(issuer);
      if(!keys){keys=createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs'),{timeoutDuration:5000,cooldownDuration:30000,cacheMaxAge:300000});keySets.set(issuer,keys);}
      const {payload}=await jwtVerify(token!,keys,{issuer,audience,algorithms:['RS256'],requiredClaims:['exp','iat','sub','email'],clockTolerance:0});
      if(typeof payload.sub!=='string'||!payload.sub||typeof payload.email!=='string'||payload.email.toLowerCase()!==email.toLowerCase()||typeof payload.iat!=='number'||payload.iat>Date.now()/1000)deny(403,'Access denied');
      owner=payload.sub!;
    }catch(error){if(error instanceof AccessError)throw error;deny(401,'Authentication failed');}
    origins=new Set([origin]);
  }
  const origin=request.headers.get('origin');
  // Google redirects are navigations, but the callback still requires identity and one-use OAuth state.
  const callback=url.pathname==='/api/gmail/callback'&&request.method==='GET';
  // Access login can return a cross-site top-level GET. Only allow document
  // navigation to the frontend after host/JWT/owner checks; API and write CSRF
  // rules remain unchanged, and an explicit foreign Origin is still rejected.
  const frontendNavigation=env.LOCAL_ONLY==='false'&&request.method==='GET'&&
    url.pathname!=='/api'&&!url.pathname.startsWith('/api/')&&
    request.headers.get('sec-fetch-mode')==='navigate'&&request.headers.get('sec-fetch-dest')==='document';
  if(!callback&&(origin&&!origins.has(origin)||request.headers.get('sec-fetch-site')==='cross-site'&&!frontendNavigation))deny(403,'Cross-origin access denied');
  if(!['GET','HEAD'].includes(request.method)&&(!origin||!origins.has(origin)||request.headers.get('x-radar-local')!=='1'))deny(403,'Request header and origin required');
  return owner;
}
export function oauthCookie(state:string,production:boolean):string {
  return `radar_oauth=${state}; HttpOnly; SameSite=Lax; Path=/api/gmail; Max-Age=${state?'600':'0'}${production?'; Secure':''}`;
}
export function secureResponse(response:Response,production:boolean):Response {
  const headers=new Headers(response.headers);
  headers.set('Cache-Control','no-store');headers.set('X-Content-Type-Options','nosniff');headers.set('Referrer-Policy','no-referrer');headers.set('X-Frame-Options','DENY');
  headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(production){
    headers.set('Strict-Transport-Security','max-age=31536000');
    // Angular currently uses runtime component styles and style bindings; scripts remain strict.
    headers.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'");
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
