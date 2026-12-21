import { DatePipe } from '@angular/common';
import { HostListener } from '@angular/core';
import { MarketRateService, stale } from '../../core/market/market-rate.service';
import { formatInr } from '../../core/financial/decimal';
import { inclusiveRate, baseRate, defaultGst } from './estimate';
type Item=ReturnType<typeof line>;
import { Input, OnInit } from '@angular/core';
import type { Intent } from '../assistant/intent';
import { Component, inject, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { WorkspaceService } from '../dashboard/workspace.service';
import { AuthService } from '../../core/auth/auth.service';
import { Database } from '../../core/supabase/database.types';
import { indiaDay } from '../diary/calendar';
import { draft, calculate, line, Estimate } from './estimate';
import { savePdf } from '../../core/files/pdf-export';

type Snapshot = Database['public']['Tables']['ss_estimates']['Row'];
@Component({
  selector: 'ss-quotations',
  standalone: true,
  imports: [FormsModule,DatePipe],
  templateUrl:'./quotations.html',
  styleUrl:'./quotations.scss',
})
export class QuotationsComponent implements OnDestroy, OnInit {
  @Input() initial?: Intent;
  ngOnInit() {
    const i = this.initial;
    if (i?.kind !== 'quote') return;
    this.reset();
    this.q.lines = [
      { ...line(), grams: i.grams, purity: i.purity || (i.metal==='gold'?'24K':'999'), metal: i.metal, making: i.metal === 'gold' ? '' : '0' },
    ];
  }
  private market=inject(MarketRateService);
  private workspace = inject(WorkspaceService);
  private auth = inject(AuthService);
  private cd = inject(ChangeDetectorRef);
  private client = this.workspace.client!;
  private key = '';
  private id = crypto.randomUUID();
  private generation = 0;
  business = '';
  previous: string | null = null;
  rows: Snapshot[] = [];
  q = draft();
  line = line;
  today = indiaDay;
  private manual=new WeakMap<Item,string>();
  private applied=new WeakMap<Item,string>();
  fetching=false;
  updated='';
  rateStatus='';
  money=formatInr;
  inclusive=inclusiveRate;
  get gold(){
    return this.market.quote(this.business,'gold','24K')?.value ?? '';
  }
  price(l:Item){
    try{return this.manual.get(l)??inclusiveRate(l.rate,this.q.gst);}
    catch{return '';}
  }
  typePrice(l:Item,value:string){
    this.applied.delete(l);
    this.manual.set(l,value);
    l.rate=baseRate(value,this.q.gst);
  }
  source(l:Item){
    if(this.manual.has(l))return 'Manual rate';
    if(!l.rate)return 'Enter a rate';
    return this.applied.has(l)?'Market rate':'Saved rate';
  }
  useRate(l:Item){
    const quote=this.market.quote(this.business,l.metal==='gold'?'gold':'silver',l.purity);
    if(!quote)return;
    l.rate=quote.value;
    this.manual.delete(l);
    this.applied.set(l,quote.value);
  }
  changeMetal(l:Item){
    l.purity=l.metal==='gold'?'24K':'999';
    l.making='0';
    this.changePurity(l);
  }
  changePurity(l:Item){
    l.rate='';
    this.manual.delete(l);
    this.applied.delete(l);
    this.useRate(l);
  }
  addItem(){
    const item=line();
    this.useRate(item);
    this.q.lines.push(item);
  }
  @HostListener('window:online')
  async fetchRates(reprice=false){
    if(!this.business||this.fetching||this.busy)return;
    const generation=this.generation;
    this.fetching=true;
    this.rateStatus='';
    try{
      const snapshot=await this.market.load(this.business);
      if(generation!==this.generation)return;
      if(stale(snapshot)){this.rateStatus='Market update overdue. Check saved rates or enter a price.';return;}
      this.updated=snapshot.lastUpdatedAt;
      if(!this.busy)for(const item of this.q.lines){
        if(!this.manual.has(item) && (!item.rate || (reprice && this.applied.has(item))))this.useRate(item);
      }
    }catch{
      if(generation===this.generation)this.rateStatus='Rates unavailable. Saved prices are unchanged. You can enter a price manually.';
    }finally{
      if(generation===this.generation){this.fetching=false;this.cd.markForCheck();}
    }
  }
  busy = false;
  message = '';
  private sub = this.workspace.activeWorkspace$.subscribe((w) => {
    if(w?.id && w.id===this.business && this.key==='ss-estimate:'+this.auth.user?.id+':'+w.id)return;
    this.generation++;
    this.fetching=false;this.updated='';this.rateStatus='';
    this.business = w?.id ?? '';
    this.rows = [];
    this.reset();
    this.busy = false;
    this.message = '';
    if (!w || !this.auth.user) return;
    this.key = 'ss-estimate:' + this.auth.user.id + ':' + w.id;
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (saved) {
        this.q = saved.q;
        this.q.gst ||= defaultGst;
        for(const l of this.q.lines)l.purity ||= l.metal==='gold'?'24K':'999';
        this.previous = saved.previous;
        this.id = saved.id;
      }
    } catch {
      this.message = 'Draft storage unavailable.';
    }
    void this.refresh();
    void this.fetchRates();
  });
  ngOnDestroy() {
    this.generation++;
    this.sub.unsubscribe();
  }
  get totals() {
    try {
      return calculate(this.q);
    } catch {
      return null;
    }
  }
  details(s: Snapshot) {
    return s.details as Estimate;
  }
  reset() {
    this.q = draft();
    if(this.business)this.useRate(this.q.lines[0]);
    this.previous = null;
    this.id = crypto.randomUUID();
  }
  copy(s: Snapshot, revise: boolean) {
    if (!confirm('Replace the current editor contents?')) return;
    this.reset();
    this.q = structuredClone(this.details(s));
    this.previous = revise ? s.id : null;
    this.message='Saved prices retained. Use market rate to update an item.';
  }
  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify({ q: this.q, previous: this.previous, id: this.id }));
      this.message = 'Draft saved on this device.';
      return true;
    } catch {
      this.message = 'Could not save this draft.';
      return false;
    }
  }
  async refresh() {
    const generation = this.generation;
    const { data, error } = await this.client
      .from('ss_estimates')
      .select('*')
      .eq('business_id', this.business)
      .order('created_at', { ascending: false })
      .limit(50);
    if (generation !== this.generation) return;
    this.rows = data ?? [];
    if (error) this.message = 'Estimate history unavailable. You can still prepare a draft.';
    this.cd.markForCheck();
  }
  async finalize() {
    const total = this.totals;
    if (!total || this.busy || !confirm('Finalize this estimate for ₹' + total.total + '?') || !this.save())
      return;
    const generation = this.generation;
    this.busy = true;
    const { error } = await this.client.rpc('ss_finalize_estimate', {
      p_business: this.business,
      p_id: this.id,
      p_previous: this.previous,
      p_details: this.q,
      p_expected: total.total,
    });
    if (generation !== this.generation) return;
    this.busy = false;
    if (error) this.message = 'Finalization not confirmed. Refresh before retrying.';
    else {
      localStorage.removeItem(this.key);
      this.reset();
      this.message = 'Estimate finalized.';
    }
    await this.refresh();
  }
  async accept(s: Snapshot) {
    if (this.busy || !confirm('Record customer acceptance of E-' + s.number + '?')) return;
    const generation = this.generation;
    this.busy = true;
    const { error } = await this.client.rpc('ss_accept_estimate', { p_id: s.id, p_business: this.business });
    if (generation !== this.generation) return;
    this.busy = false;
    this.message = error ? 'Acceptance not confirmed.' : 'Acceptance recorded.';
    await this.refresh();
  }
  async pdf(s: Snapshot) {
    try {
      const { estimatePdf } = await import('./estimate-pdf');
      const doc=await estimatePdf(s.shop,s.number,s.created_at,this.details(s));
      await savePdf(doc,'Estimate-'+s.number+'.pdf','Estimate');
    } catch {
      this.message = 'Could not export estimate.';
      this.cd.markForCheck();
    }
  }
}




