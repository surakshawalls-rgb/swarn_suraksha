import { environment } from '../../../environments/environment';
import { CalcAccess } from '../../calculator/access';
import { CommonModule, registerLocaleData } from '@angular/common';
import enIN from '@angular/common/locales/en-IN';
import { Component, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountAccessService } from '../../core/auth/account-access.service';
import { AuthService } from '../../core/auth/auth.service';
import { DeveloperCreditComponent } from '../login/developer-credit.component';
import { PaymentProfileComponent } from '../dashboard/payment-profile.component';
import type { BusinessWorkspace } from '../dashboard/workspace.service';

registerLocaleData(enIN);
type Prices=Record<'open'|'high'|'low'|'close',number>;
type Snapshot={gold:Prices;silver:Prices;time:number;start:number;fxDate:string};
type Point={time:number;gold:number;silver:number};

@Component({
 standalone:true,imports:[CommonModule,RouterLink,DeveloperCreditComponent,PaymentProfileComponent],
 templateUrl:'./home.component.html',styleUrl:'./home.component.scss'
})
export class HomeComponent implements OnDestroy {
 constructor(public auth:AuthService,private access:AccountAccessService,private cd:ChangeDetectorRef,public calculator:CalcAccess){}
 points:Point[]=[];
 readonly guides=[
  {name:'Gold & silver coins',note:'Compare the weight and purity stamped on the coin with the seller’s invoice.'},
  {name:'Gold & silver bars',note:'Check the net weight, fineness and any premium above the metal price.'},
  {name:'One-gram jewellery',note:'Ask whether the piece is plated and which base metal is used. The name alone does not tell you its gold content.'},
  {name:'Diamond jewellery',note:'Compare cut, colour, clarity and carat weight. Ask for the stone and metal charges separately.'}
 ];
 business=false;
 shops:BusinessWorkspace[]=[];
 selected=0;
 delayed=false;
 loading=true;

 readonly ranges=['Live','24h','7d','30d'];
 range=this.ranges.indexOf('30d');
 now=Date.now();
 history:Point[]=[];
 private readonly cacheKey="ss.inr.spot.v1";
 private timer?:ReturnType<typeof setInterval>;
 private visit=0;
 private abort?:AbortController;

 private nextCheck=0;

 shared:Point[]=[];
 daily:Point[]=[];
 ohlc:Record<number,Snapshot>={};
 private summary(key:'gold'|'silver',scale:number){
   const snapshot=this.ohlc[this.range], row=snapshot?.[key], latest=this.latest;
   if(!row||!latest||snapshot.time>this.now+60000||this.now-snapshot.time>4*3600000)return null;
   const istDay=(t:number)=>Math.floor((t+19800000)/86400000);
   if(!this.range && istDay(snapshot.time)!==istDay(this.now))return null;
   const {open,high,low,close}=row;
   if(![open,high,low,close].every(v=>Number.isFinite(v)&&v>0)||low>Math.min(open,close)||high<Math.max(open,close))return null;
   const price=latest[key];
   const change=Number(((price-open)*scale).toFixed(2));
   return {
     time:snapshot.time,fxDate:snapshot.fxDate,change,percent:100*(price/open-1),
     position:high===low?(price>high?100:price<low?0:50):Math.max(0,Math.min(100,100*(price-low)/(high-low))),
     outside:price>high?'Above snapshot high':price<low?'Below snapshot low':'',
     values:[{name:'Open',price:open*scale},{name:'High',price:high*scale},
             {name:'Low',price:low*scale},{name:'Close',price:close*scale}]
   };
 }
 private historyRequest?:AbortController;
 private historyUntil=0;
 historyOffline=false;
 get latest(){const live=this.points.at(-1), saved=this.shared.at(-1);return saved && (!live || saved.time>live.time)?saved:live;}
 private async syncHistory(){
   if(this.historyRequest || Date.now()<this.historyUntil)return;
   const key='ss.spot.shared.v3';
   const apply=(data:{points:Point[],daily?:Point[],ohlc?:Record<number,Snapshot>,until:number})=>{
     const valid=(p:Point)=>Number.isFinite(p.time)&&p.time<=Date.now()+60000&&
       Number.isFinite(p.gold)&&p.gold>0&&Number.isFinite(p.silver)&&p.silver>0;
     this.shared=data.points.filter(valid);
     this.ohlc=data.ohlc??{};
     this.daily=(data.daily??[]).filter(valid);
     this.historyUntil=data.until;
   };
   try{
     const saved=localStorage.getItem(key);
     if(saved)apply(JSON.parse(saved));
     if(this.historyUntil>Date.now())return;
   }catch{ /* Fetch a fresh copy if storage isn't available. */ }
   const controller=this.historyRequest=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),20000);
   try{
     const response=await fetch(environment.supabaseUrl+'/functions/v1/spot-prices?history=1',{signal:controller.signal});
     if(!response.ok)throw new Error();
     const data={...await response.json(),until:Date.now()+3600000};
     apply(data);
     this.historyOffline=false;
     try{localStorage.setItem(key,JSON.stringify(data));}catch{ /* Keep in memory. */ }
   }catch{
     if(this.historyRequest===controller){
       this.historyOffline=true;
       this.historyUntil=Date.now()+300000;
     }
   }finally{
     clearTimeout(timeout);
     if(this.historyRequest===controller)this.historyRequest=undefined;
     this.cd.markForCheck();
   }
 }
 selectRange(index:number){
   this.range=index;
   void this.syncHistory();

 }
 private restore(){
   try{
     const raw=localStorage.getItem(this.cacheKey);
     if(!raw)return;
     const cache=JSON.parse(raw);
     const now=Date.now();
     const valid=(p:Point)=>p && Number.isFinite(p.time) && p.time>now-30*86400000 && p.time<=now+60000 &&
       Number.isFinite(p.gold) && p.gold>0 && Number.isFinite(p.silver) && p.silver>0;
     const points:Point[]=cache.points.filter(valid).slice(-12);
     if(points.length && points.at(-1)!.time>=(this.latest?.time??0)){
       this.points=points;
       this.history=cache.history.filter(valid).slice(-721);
       this.delayed=!!cache.delayed || now-this.latest!.time>120000;
     }
     if(Number.isFinite(cache.until) && cache.until>now && cache.until<=now+120000){
       this.nextCheck=cache.until;
       this.loading=false;
     }
   }catch{ /* Storage may be disabled. Keep the in-memory quotes. */ }
 }
 private persist(){
   try{
     localStorage.setItem(this.cacheKey,JSON.stringify({points:this.points,history:this.history,until:this.nextCheck,delayed:this.delayed}));
   }catch{ /* The in-memory cache still works. */ }
 }
 private async quote(symbol:'XAU'|'XAG',signal:AbortSignal){
   const response=await fetch('https://api.gold-api.com/price/'+symbol+'/INR',{signal,cache:'no-store',redirect:'error'});
   if(response.status===429)this.nextCheck=Date.now()+120000;
   if(!response.ok)throw new Error('Price unavailable');
   const data=await response.json();
   const time=Date.parse(data.updatedAt);
   if(data.currency!=='INR'||data.symbol!==symbol||!Number.isFinite(data.price)||data.price<=0||
      !Number.isFinite(time)||time>Date.now()+60000)throw new Error('Invalid quote');
   return {time,price:data.price/31.1035};
 }
 get charts(){
   const end=this.now, duration=[21600000,86400000,604800000,2592000000][this.range],start=end-duration;
   const merged=new Map<number,Point>();
   for(const p of [...(this.range>=2?this.daily:[]),...this.shared,...this.history,...this.points]){
     if(p.time<=end)merged.set(p.time,p);
   }
   const data=Array.from(merged.values()).sort((a,b)=>a.time-b.time);
   const visible=data.filter(p=>p.time>=start && p.time<=end);
   const prior=data.filter(p=>p.time<start).at(-1);
   if(!this.range && prior && start-prior.time<120000)visible.unshift({...prior,time:start});
   return (['gold','silver'] as const).map(key=>{
     const scale=key==='gold'?1:10;
     const values=visible.map(p=>p[key]*scale);
     const low=Math.min(...values),high=Math.max(...values);
     const span=Math.max(high-low,0.02);
     const coords=visible.map((p,i)=>({x:400*(p.time-start)/duration,y:60-94*(values[i]-(low+high)/2)/span}));
     const last=coords.at(-1);
     if(last && !this.range && this.points.length && !this.delayed && end-visible.at(-1)!.time<120000)coords.push({...last,x:400});
     const line=coords.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join(' ');
     const tip=coords.at(-1);
     return {key,summary:this.summary(key,scale),start,end,line,low,high,tip,area:tip?coords[0].x+',120 '+line+' '+tip.x+',120':'',count:visible.length};
   });
 }
 private tick=()=>{
   if(document.hidden)return;
   this.now=Date.now();
   if(this.now>=this.historyUntil)void this.syncHistory();
   if(this.now>=this.nextCheck && !this.abort){

     void this.load();
   }
   this.cd.markForCheck();
 };
 // Ionic retains views after navigation. Recheck the account on every visit.
 async ionViewWillEnter(){
   const visit=++this.visit;
   clearInterval(this.timer);
   this.business=false;
   this.shops=[];
   this.selected=0;
   this.restore();
   this.tick();
   this.timer=setInterval(this.tick,1000);
   document.addEventListener('visibilitychange',this.tick);

   try{
     await this.auth.initialize();
     if(this.auth.user){
       const a=await this.access.load();
       if(visit!==this.visit)return;
       this.business=a.user_id===this.auth.user?.id && a.business_access;
       if(this.business){
         this.shops=a.businesses.flatMap(b=>{
           const role=b.membership_role;
           if(!b.access_allowed || !['owner','admin','staff'].includes(role))return [];
           return [{id:b.business_id,name:b.business_name,role:role as BusinessWorkspace['role']}];
         });
       }
     }
   }catch{if(visit===this.visit)this.business=false;}
   this.cd.markForCheck();
 }

 async load(){
   if(this.abort)return;
   const request=this.abort=new AbortController();
   const update=async()=>{
     if(request.signal.aborted)return;
     // Re-read after acquiring the cross-tab lock to reuse another tab's request.
     this.restore();
     const now=Date.now();
     if(this.nextCheck>now)return;
     this.nextCheck=now+35000;
     this.persist();
     const timeout=setTimeout(()=>request.abort(),12000);
     try{
       const [g,s]=await Promise.all([this.quote('XAU',request.signal),this.quote('XAG',request.signal)]);
       const time=Math.min(g.time,s.time);
       if(Math.abs(g.time-s.time)>120000 || time<(this.latest?.time??0))throw new Error('Stale quotes');
       const point={gold:g.price,silver:s.price,time};
       this.points=[...this.points.filter(p=>p.time<time),point].slice(-12);
       const hour=(t:number)=>Math.floor(t/3600000+5.5);
       this.history=[...this.history.filter(p=>p.time>now-30*86400000 && hour(p.time)<hour(time)),point];
       this.delayed=Date.now()-time>120000;
     }catch{request.abort();this.delayed=true;}
     finally{clearTimeout(timeout);this.persist();}
   };
   try{
     if(navigator.locks)await navigator.locks.request(this.cacheKey,update);
     else await update();
   }catch{this.delayed=true;}
   finally{this.abort=undefined;this.loading=false;this.cd.markForCheck();}
 }
 ionViewWillLeave(){this.visit++;clearInterval(this.timer);document.removeEventListener('visibilitychange',this.tick);this.historyRequest?.abort();this.historyRequest=undefined;this.abort?.abort();this.shops=[];this.business=false;}
 ngOnDestroy(){this.ionViewWillLeave();}
}
