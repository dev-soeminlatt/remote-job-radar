import {AfterViewInit,Directive,ElementRef,HostListener,OnDestroy} from '@angular/core';

@Directive({selector:'[radarDialog]',standalone:true,host:{tabindex:'-1'}})
export class DialogDirective implements AfterViewInit,OnDestroy {
  private previous=document.activeElement as HTMLElement|null;
  constructor(private element:ElementRef<HTMLElement>){}
  private controls(){return Array.from(this.element.nativeElement.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary')).filter(e=>e.getClientRects().length>0);}
  ngAfterViewInit(){setTimeout(()=>this.controls()[0]?.focus());}
  @HostListener('keydown',['$event']) key(event:KeyboardEvent){
    if(event.key!=='Tab')return;
    const controls=this.controls(),first=controls[0],last=controls.at(-1);
    if(!first){event.preventDefault();return;}
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
  ngOnDestroy(){if(this.previous?.isConnected)setTimeout(()=>this.previous?.focus());}
}
