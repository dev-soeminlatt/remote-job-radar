import {Component,OnInit,OnDestroy,signal,Output,EventEmitter} from '@angular/core';import {CommonModule} from '@angular/common';import {FormsModule} from '@angular/forms';import {nextExecution} from '../shared/scheduler';
@Component({selector:'radar-scheduler',standalone:true,imports:[CommonModule,FormsModule],template:`
<section class="panel source-panel"><h2>Scheduled discovery</h2><p>Run <code>npm run scheduler</code> alongside the local app. One due source is processed per check. Closing the browser is fine; stopping either process pauses discovery.</p>
@if(error()){<p class="alert error" role="alert">{{error()}}</p>}@if(state();as s){<p role="status">{{s.active?'Scan running':alive()?'Scheduler recently checked in':'Scheduler stopped / no recent heartbeat'}} · Last check: {{s.heartbeat?(s.heartbeat|date:'medium'):'never'}}</p>
@for(c of s.schedules;track c.sourceId){<div class="source-row"><label class="check"><input type="checkbox" [(ngModel)]="c.enabled">{{label(c.sourceId)}}</label><label>Interval in minutes<input type="number" [min]="c.sourceId==='gmail'?5:60" max="10080" [(ngModel)]="c.minutes"></label><span>{{source(c.sourceId)?.blocked||'Verified source'}}<br>Next execution: {{c.enabled?(next(c)|date:'medium'):'disabled'}}</span></div>}
<p>Defaults: Gmail 30 minutes; public sources 360 minutes. Existing cooldowns and Retry-After limits take precedence. Gmail scheduling is restricted to JobRadar.</p>
<div class="actions"><button (click)="save()" [disabled]="busy()">Save schedules</button><button (click)="check()" [disabled]="busy()">Check due schedules</button><button (click)="load()" [disabled]="busy()">Refresh scheduler status</button></div>
<details><summary>Scheduled execution history ({{s.runs.length}})</summary>@for(r of s.runs;track r.id){<p>{{r.at|date:'medium'}} · {{label(r.sourceId)}} · {{r.status}}<br>{{r.message}}</p>}@if(!s.runs.length){<p>No scheduled runs yet.</p>}</details>
}</section>`})
export class SchedulerComponent implements OnInit,OnDestroy {
 @Output() changed=new EventEmitter<void>();state=signal<any>(null);error=signal('');busy=signal(false);timer?:ReturnType<typeof setInterval>;clock=signal(Date.now());
 ngOnInit(){void this.load();this.timer=setInterval(()=>{this.clock.set(Date.now());void this.health();},30000);}ngOnDestroy(){clearInterval(this.timer);}
 alive(){return this.state()?.heartbeat&&this.clock()-Date.parse(this.state().heartbeat)<150000;}
 source(id:string){return this.state()?.sources.find((s:any)=>s.id===id);}
 label(id:string){const s=this.source(id);return s?s.provider+(s.board?' / '+s.board:''):id;}
 next(c:any){const s=this.source(c.sourceId);return s&&c.nextRun?nextExecution(c,s):null;}
 async api(method='GET',data?:unknown,path=''){const r=await fetch('/api/scheduler'+path,{method,headers:method==='GET'?{}:{'Content-Type':'application/json','X-Radar-Local':'1'},body:data===undefined?undefined:JSON.stringify(data)});const p=await r.json();if(!r.ok)throw new Error(p.error||'Scheduler request failed');return p;}
 async health(){try{const fresh=await this.api();const current=this.state();if(current)this.state.set({...fresh,revision:current.revision,schedules:current.schedules.map((c:any)=>({...c,nextRun:fresh.schedules.find((s:any)=>s.sourceId===c.sourceId)?.nextRun||c.nextRun}))});}catch{this.error.set('Scheduler status could not refresh; check the local API.');}}
 async load(){try{this.state.set(await this.api());this.clock.set(Date.now());}catch(e){this.fail(e);}}
 fail(e:unknown){this.error.set(e instanceof Error?e.message:'Scheduler unavailable');}
 async save(){this.busy.set(true);this.error.set('');try{this.state.set(await this.api('PUT',this.state()));}catch(e){this.fail(e);}finally{this.busy.set(false);}}
 async check(){this.busy.set(true);this.error.set('');try{await this.api('POST',{},'/tick');await this.load();this.changed.emit();}catch(e){this.fail(e);}finally{this.busy.set(false);}}
}
