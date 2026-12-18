import {Component,signal,output} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {defaultGmail,type GmailState} from '../shared/gmail';
@Component({selector:'radar-gmail',standalone:true,imports:[CommonModule,FormsModule],template:`
<section class="panel source-panel" aria-label="Gmail Job Alerts">
 <div class="panel-heading"><div><h2>Gmail Job Alerts</h2><p>{{connected()?'Connected · read-only':'Disconnected'}} · {{configured()?'OAuth configured locally':'OAuth credentials not configured'}}</p></div><button class="primary" (click)="scan()" [disabled]="busy()||!connected()">Scan Gmail Now</button></div>
 <p>Only emails under your selected label from enabled platform domains are processed. Google grants mailbox-wide read permission; the app enforces the label boundary. No messages are sent, modified, deleted, or marked read.</p>
 @if(error()){<p class="alert error" role="alert">{{error()}}</p>}@if(message()){<p class="alert success" role="status">{{message()}}</p>}
 <fieldset [disabled]="busy()"><legend>Alert settings</legend><label>Gmail label<input [(ngModel)]="state.label" maxlength="100"></label><p class="hint">Create JobRadar in Gmail and label only recruitment alerts. No attachments or unrelated email bodies are downloaded. Sender domains are routing hints, not verified recruiter identity.</p>
 @for(p of state.platforms;track $index){<div class="source-row"><label><input type="checkbox" [(ngModel)]="p.enabled"> Enabled</label><label>Platform name<input [(ngModel)]="p.name"></label><label>Sender / job domains (comma separated)<input [ngModel]="p.domains.join(', ')" (ngModelChange)="domains($index,$event)"></label><button (click)="remove($index)">Remove platform</button></div>}
 <div class="actions"><button (click)="add()" [disabled]="state.platforms.length>=20">Add platform</button><button (click)="save()">Save Gmail settings</button></div>
 @if(!connected()){<label><input type="checkbox" [(ngModel)]="authorize"> I authorize read-only Gmail access for the selected job-alert label.</label><button (click)="connect()" [disabled]="!configured()||!authorize">Authorize Gmail with Google</button><p class="hint">Configure credentials using GMAIL_SETUP.md first. This opens Google consent; it does not start a scan.</p>}@else{<button (click)="disconnect()">Disconnect Gmail and revoke access</button>}
 </fieldset>
 <p>Last successful scan: {{state.lastSuccess?(state.lastSuccess|date:'medium'):'Never'}} · Next scan: {{nextScan?(nextScan|date:'medium'):'Now'}}</p>
 <p class="hint">Up to 10 emails per scan, five-minute minimum interval. Further pages continue on subsequent scans. Email-derived jobs always require review. Missing details stay unknown; original job pages are never fetched.</p>
 <h3>Gmail scan history</h3><div class="scan-history">@for(r of state.runs;track $index){<article><strong>{{r.status}} · {{r.at|date:'medium'}}</strong><p>{{r.processed}} emails processed · {{r.imported}} jobs imported · {{r.duplicates}} duplicate jobs skipped · {{r.parsingFailures}} parsing failures · {{r.skipped}} emails skipped</p>@if(r.error){<p class="error">{{r.error}}</p>}</article>}@empty{<p>No Gmail scans yet.</p>}</div>
</section>`})
export class GmailComponent {
 changed=output<void>();state:GmailState=defaultGmail();configured=signal(false);connected=signal(false);busy=signal(true);error=signal('');message=signal('');authorize=false;nextScan='';
 constructor(){void this.reload().catch(e=>this.fail(e)).finally(()=>this.busy.set(false));}
 async api(path='',method='GET',data?:unknown){const response=await fetch('/api/gmail'+path,{method,headers:{'Content-Type':'application/json','X-Radar-Local':'1'},body:data===undefined?undefined:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw new Error(result.error||'Gmail request failed');return result;}
 async reload(){const result=await this.api();this.state=result.state;this.configured.set(result.configured);this.connected.set(result.connected);this.nextScan=result.nextScan;}
 fail(error:unknown){this.error.set(error instanceof Error?error.message:'Gmail request failed');}
 domains(i:number,value:string){this.state.platforms[i].domains=value.split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);}
 add(){this.state.platforms.push({name:'Other',domains:['example.com'],enabled:false});}remove(i:number){this.state.platforms.splice(i,1);}
 async perform(action:()=>Promise<void>){this.busy.set(true);this.error.set('');this.message.set('');try{await action();}catch(e){this.fail(e);}finally{this.busy.set(false);}}
 save(){return this.perform(async()=>{await this.api('','PUT',this.state);await this.reload();this.message.set('Gmail settings saved locally.');});}
 connect(){return this.perform(async()=>{await this.api('','PUT',this.state);const result=await this.api('/connect','POST',{authorize:this.authorize});window.location.assign(result.url);});}
 disconnect(){return this.perform(async()=>{const result=await this.api('/disconnect','POST',{});await this.reload();this.authorize=false;this.message.set(result.message);});}
 scan(){return this.perform(async()=>{await this.api('','PUT',this.state);const result=await this.api('/scan','POST',{});await this.reload();this.changed.emit();this.message.set('Gmail scan '+result.status+'. See history below.');});}
}
