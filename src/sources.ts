import {portals,portalSearch} from '../shared/portals';
import {Component,signal,output} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {CommonModule} from '@angular/common';
import {defaultDiscovery,providerNames,sourceCatalog,isVerified,type Discovery,type Provider,type Source} from '../shared/discovery';
@Component({selector:'radar-sources',standalone:true,imports:[FormsModule,CommonModule],template:`
<section class="panel source-panel" aria-label="Auto-Scan & Sources">
  <div class="panel-heading"><div><h2>Auto-Scan & Sources</h2><p>Public feeds → local jobs. Scans run on demand while this app is open.</p></div><button class="primary" (click)="scan()" [disabled]="busy()||loading()">{{busy()?'Working…':'Scan Selected Sources'}}</button></div>
  @if(error()){<p class="alert error" role="alert">{{error()}}</p>}
  @if(message()){<p class="alert success" role="status">{{message()}}</p>}
  <fieldset [disabled]="busy()||loading()"><legend>Discovery settings</legend><div class="form-grid"><label>Search keywords (comma separated)<textarea [(ngModel)]="keywords" rows="2"></textarea></label><label>Target markets (comma separated)<textarea [(ngModel)]="markets" rows="2"></textarea></label></div>
  <div class="actions"><button (click)="select('all')">Select All</button><button (click)="select('verified')">Select Verified Sources</button><button (click)="select('none')">Clear Selection</button></div>
  <p class="hint">Selections save automatically. Requests retry temporary failures at most twice. Three consecutive failed scans pause a source; bulk selection skips paused sources. Check a source individually to retry after cooldown. Verified means successful public retrieval in the source audit, not Myanmar eligibility.</p>
  <p class="hint">Keywords match title or description. Worldwide and uncertain locations remain for review; explicit countries excluding Myanmar are always filtered. Only fully remote postings within 90 days appear in discovery; unknown posting dates are separate. WWR is excluded. These preferences never establish Myanmar eligibility.</p>
  @for(s of publicSources();track s.id){<div class="source-row"><label><input type="checkbox" [disabled]="s.provider==='wwr'" [(ngModel)]="s.enabled" (ngModelChange)="selectionChanged(s)"> {{names[s.provider]}}{{s.board?' / '+s.board:''}}</label>
    @if(isBoard(s.provider)){<label>Public board name<input [(ngModel)]="s.board" placeholder="company-board-name"></label>}
    @if(s.provider==='lever'){<label>Lever region<select [(ngModel)]="s.region"><option value="global">Global</option><option value="eu">EU</option></select></label>}
    <button (click)="scan(s.id)" [disabled]="s.provider==='wwr'||!s.enabled||!!s.nextScan&&future(s.nextScan)">Scan {{names[s.provider]}}</button><small>{{s.provider==='wwr'?'Excluded by preference':running()===s.id?'Scanning…':latest(s.id)?.status||'Not scanned'}} · {{verifiedSource(s)?'Verified endpoint':'Unverified / retry available'}}<br>Last scan: {{latest(s.id)?(latest(s.id)!.startedAt|date:'medium'):'Never'}}<br>Retrieved: {{latest(s.id)?.retrieved??'Not recorded'}} · Relevant: {{latest(s.id)?.relevant??'Not recorded'}}<br>{{s.enabled?'Enabled':'Disabled'}} · Last successful scan: {{s.lastSuccess?(s.lastSuccess|date:'medium'):'Never'}}<br>Next available: {{s.nextScan?(s.nextScan|date:'medium'):'Now'}}</small>
    @if(s.pauseReason){<p class="hint">{{s.pauseReason}} Check this source individually to retry after cooldown.</p>}@if(manualUrl(s)){<a [href]="manualUrl(s)" target="_blank" rel="noopener noreferrer">Manual search: {{names[s.provider]}}{{s.board?' / '+s.board:''}}</a>}
    @if(latest(s.id)?.error||requestErrors[s.id]){<p class="error" role="status">{{requestErrors[s.id]||latest(s.id)?.error}}</p>}
    @if(state.sources.length>6){<button (click)="remove(s.id)">Remove configuration</button>}
  </div>}
  <div class="actions"><select aria-label="Additional source provider" [(ngModel)]="additional"><option value="greenhouse">Greenhouse</option><option value="lever">Lever</option><option value="ashby">Ashby</option><option value="jobicy">Jobicy</option><option value="remotive">Remotive</option></select><button (click)="add()">Add source</button><button (click)="save()">Save discovery settings</button></div></fieldset>
  <p class="hint">Remotive: six hours; other public sources: at least one hour between reads of the same source; rate-limit responses may extend this. ATS boards require a company’s public board name, not its full URL. No global ATS search. No applications are sent.</p>
  <details><summary>Manual Job Search</summary><p>Public search links do not guarantee Myanmar eligibility. Never purchase access. Copy verified details and the original job URL into Add job; missing information stays unknown.</p><div class="form-grid"><label>Manual search keywords<input [(ngModel)]="manualKeywords"></label><label>Manual search market<input [(ngModel)]="manualMarket" list="search-markets"></label></div><datalist id="search-markets">@for(m of searchMarkets;track m){<option [value]="m"></option>}</datalist>
  @for(p of portals;track p.name){<article><strong>{{p.name}}</strong><p>{{p.note}}</p><div class="actions"><a [href]="p.url" target="_blank" rel="noopener noreferrer">Open {{p.name}}</a><a [href]="searchLink(p.url)" target="_blank" rel="noopener noreferrer">Search this portal with keywords / market</a><button (click)="manual.emit(p.name)">Add job from {{p.name}}</button></div></article>}
  </details>
  <h3>Scan history</h3><p>Latest 100 source runs. A partial scan is not a complete inventory. Missing listings are never treated as closed.</p>
  <div class="scan-history">@for(r of state.runs;track r.id){<article><strong>{{r.name}} · {{r.status}}</strong><small>{{r.startedAt|date:'medium'}}</small><p>{{r.retrieved??'Not recorded'}} retrieved · {{r.relevant??'Not recorded'}} relevant · {{r.imported}} newly discovered · {{r.duplicates}} duplicates skipped · {{r.possibleDuplicates}} need duplicate review · {{r.filtered}} filtered · {{r.failedRequests}} failed requests</p>@if(r.excluded){<p class="hint">Exclusions: {{r.excluded|json}}</p>}@if(r.error){<p class="error">{{r.error}}</p>}</article>}@empty{<p>No scans yet. Save your settings and select Scan Selected Sources.</p>}</div>
</section>`})
export class SourcesComponent {
  manual=output<string>();portals=portals.filter(p=>!Object.values(providerNames).includes(p.name));running=signal('');requestErrors:Record<string,string>={};verifiedSource=isVerified;
  async selectionChanged(s:Source){if(s.enabled)s.pauseReason='';await this.save();}
  manualUrl(s:Source){return s.provider==='greenhouse'?'https://job-boards.greenhouse.io/'+encodeURIComponent(s.board):s.provider==='lever'?'https://jobs'+(s.region==='eu'?'.eu':'')+'.lever.co/'+encodeURIComponent(s.board):s.provider==='ashby'?'https://jobs.ashbyhq.com/'+encodeURIComponent(s.board):s.provider==='himalayas'?'https://himalayas.app/jobs':s.provider==='remoteok'?'https://remoteok.com/remote-java-jobs':s.provider==='jobicy'?'https://jobicy.com/jobs':s.provider==='remotive'?'https://remotive.com/remote-jobs/software-dev':'';}
  latest(id:string){return this.state.runs.find(r=>r.sourceId===id);}
  async select(mode:string){for(const s of this.publicSources())s.enabled=!s.pauseReason&&s.provider!=='wwr'&&(mode==='all'?(!this.isBoard(s.provider)||!!s.board):mode==='verified'&&isVerified(s));await this.save();}
  manualKeywords="Senior Java Spring Boot";manualMarket="Worldwide";searchMarkets=["Worldwide","APAC","Singapore","Thailand","Malaysia","Philippines","Australia","Hong Kong","Japan","Europe","UK","US"];
  searchLink(url:string){return portalSearch(url,this.manualKeywords,this.manualMarket);}
  future(value:string){return Date.parse(value)>Date.now();}
  changed=output<void>();state:Discovery=defaultDiscovery();names=providerNames;keywords='';markets='';additional:Provider='greenhouse';busy=signal(false);loading=signal(true);error=signal('');message=signal('');
  constructor(){void this.reload();}
  async api(path='',method='GET',data?:unknown){const r=await fetch('/api/discovery'+path,{method,headers:method==='GET'?{}:{'Content-Type':'application/json','X-Radar-Local':'1'},body:data===undefined?undefined:JSON.stringify(data)});const b=await r.json();if(!r.ok)throw new Error(b.error||'Discovery request failed');return b;}
  async reload(){try{this.state=await this.api();this.state.sources=sourceCatalog(this.state.sources);this.keywords=this.state.keywords.join(', ');this.markets=this.state.markets.join(', ');}catch(e){this.fail(e);}finally{this.loading.set(false);}}
  fail(e:unknown){this.error.set(e instanceof Error?e.message:'Discovery failed');}
  publicSources(){return this.state.sources.filter(s=>s.provider!=='gmail');}
  isBoard(p:Provider){return ['greenhouse','lever','ashby'].includes(p);}
  add(){if(this.state.sources.length>=20)return;this.state.sources.push({id:crypto.randomUUID(),provider:this.additional,board:'',region:'global',enabled:false,lastSuccess:'',nextScan:''});}
  remove(id:string){this.state.sources=this.state.sources.filter(s=>s.id!==id);}
  async persist(){this.state=await this.api('','PUT',{...this.state,keywords:this.keywords.split(',').map(s=>s.trim()).filter(Boolean),markets:this.markets.split(',').map(s=>s.trim()).filter(Boolean)});}
  async save(){this.busy.set(true);this.error.set('');try{await this.persist();this.message.set('Discovery settings saved locally.');}catch(e){this.fail(e);}finally{this.busy.set(false);}}
  async scan(sourceId?:string){this.busy.set(true);this.error.set('');this.message.set('');let count=0;try{await this.persist();const enabled=this.state.sources.filter(s=>s.provider!=='gmail'&&s.provider!=='wwr'&&(!sourceId||s.id===sourceId)&&s.enabled&&(!s.nextScan||Date.parse(s.nextScan)<=Date.now()));for(const s of enabled){this.running.set(s.id);delete this.requestErrors[s.id];try{await this.api('/scan','POST',{sourceId:s.id});count++;}catch(e){this.requestErrors[s.id]=e instanceof Error?e.message:'Request failed';}await this.reload();this.changed.emit();}this.running.set('');await this.reload();this.changed.emit();this.message.set(count?`Finished ${count} source scan(s). Results and failures are shown below.`:'No source is ready. Enable a source or wait for its cooldown.');}catch(e){this.fail(e);}finally{this.running.set('');this.busy.set(false);}}
}
