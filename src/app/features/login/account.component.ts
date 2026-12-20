import { DeveloperCreditComponent } from './developer-credit.component';
import { RatePushService } from '../../core/notifications/rate-push.service';
import { ActivatedRoute } from '@angular/router';
import { RatesComponent } from '../rates/rates.component';
import { CommonModule } from '@angular/common';
import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AccountAccess, AccountAccessService, Application } from '../../core/auth/account-access.service';
import { Json } from '../../core/supabase/database.types';
import { ACCOUNT_COPY, copyText } from '../../core/ui/auth-copy';
import { UiPrefsService } from '../../core/ui/ui-prefs.service';
interface AdminBusiness {business_id:string; business_name:string; status:string; active_members:number; id?:string;}
@Component({standalone:true,imports: [DeveloperCreditComponent, CommonModule,FormsModule,RouterLink,RatesComponent],styleUrls:['./account.scss','./account-admin.scss'],template:`
<main class="access-page admin-access-page acc-user" data-no-translate><section class="access-card" [class.admin-card]="access?.platform_admin_access">
<header class="acc-head">
  <div class="acc-brand">
    <a routerLink="/" aria-label="Home"><img class="sw-coin" src="/swarna-coin.svg" width="48" height="48" alt=""></a>
    <div class="acc-title">
      <h1>{{access?.platform_admin_access ? 'SwarnaSuraksha ? Admin' : 'SwarnaSuraksha'}}</h1>
      <p class="acc-email">{{auth.user?.email}}</p>
    </div>
  </div>
  <button type="button" class="security-toggle" aria-controls="account-security"
          [attr.aria-expanded]="securityExpanded" (click)="toggleSecurity()">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
        <path d="M12 2 3.5 5v6c0 5 4 9 8.5 11 4.5-2 8.5-6 8.5-11V5zM8 12l3 3 5-6"/>
      </svg>
      {{t('title')}}
  </button>
  <div class="security-panel" id="account-security" [hidden]="!securityExpanded">
    @if(access && push.eligibleForReminder(access)){
      <label class="reminder"><input type="checkbox" [checked]="push.remindersEnabled(access.user_id)"
        (change)="push.setReminders(access.user_id,$any($event.target).checked)">Occasional business registration reminders</label>
    }
    <p class="profile-details" *ngIf="!access?.platform_admin_access && auth.user?.user_metadata?.['full_name'] as name">
      <strong>{{name}}</strong>
      <span *ngIf="auth.user?.user_metadata?.['profile_mobile'] as mobile"> · {{mobile}}</span>
    </p>
    <div class="acc-head-actions">
      <a class="acc-ghost" routerLink="/account/security">{{t('passwordSettings')}}</a>
      <button class="secondary" (click)="refresh()" [disabled]="busy">{{t('btnRefresh')}}</button>
      <button class="secondary sign-out" (click)="signOut()" [disabled]="busy">{{t('btnSignOut')}}</button>
    </div>
    <section class="acc-card verify" *ngIf="!access?.platform_admin_access && needsLegacyPasswordVerification"><h2>{{t('verTitle')}}</h2><p class="acc-desc">{{t('verDesc')}}</p><form (ngSubmit)="verify()"><label>{{t('passLabel')}}<input type="password" name="verifyPassword" [(ngModel)]="verificationPassword" autocomplete="current-password" required></label><button [disabled]="busy || !verificationPassword">{{t('btnVerify')}}</button></form></section>
  </div>
</header>
<p *ngIf="busy" class="acc-alert info" role="status">{{t('working')}}</p><p *ngIf="error" class="error acc-alert" role="alert">{{error}}</p><p *ngIf="notice" class="acc-alert success" role="status">{{notice}}</p>
<ng-container *ngIf="access as a"><ng-container *ngIf="!a.platform_admin_access">

<app-rates [embedded]="true" [personal]="true">
  <div class="business-actions">
    <button class="business-action" [class.outline]="a.business_access" type="button"
            #registerButton aria-controls="registration" [attr.aria-expanded]="registrationOpen"
            (click)="toggleRegistration(registration)">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <path d="M3 10l2-7h14l2 7M4 10v11h16V10M3 10q3 5 6 0 3 5 6 0 3 5 6 0M9 21v-6h6v6"/>
      </svg>
      {{t('register')}}
    </button>
    <a *ngIf="a.business_access" class="business-action" routerLink="/dashboard">
      {{t('btnWorkspace')}} <span aria-hidden="true">&rarr;</span>
    </a>
  </div>
</app-rates>

<section #registration id="registration" tabindex="-1" class="acc-card registration" [hidden]="!registrationOpen">
  <div class="registration-heading">
    <h2>{{t('regTitle')}}</h2>
    <button class="close-panel" type="button" [attr.aria-label]="t('closePanel')"
            (click)="registrationOpen = false; registerButton.focus()">&times;</button>
  </div>
  <p class="acc-desc" *ngIf="a.can_apply_for_business">{{t('regDesc')}}</p>
  <div *ngIf="!a.can_apply_for_business">
    <p class="acc-desc">{{t(registrationStatus)}}</p>
    <button type="button" (click)="refresh()" [disabled]="busy">{{t('btnRefresh')}}</button>
  </div>
  <form *ngIf="a.can_apply_for_business" (ngSubmit)="submitApplication()"><h3>{{t('businessDetails')}}</h3><div class="fields"><label>{{t('business_name')}}<input name="business_name" [(ngModel)]="details['business_name']" required minlength="2"></label><label>{{t('contact_name')}}<input name="contact_name" [(ngModel)]="details['contact_name']" required minlength="2"></label><label>{{t('business_type')}}<select name="business_type" [(ngModel)]="details['business_type']"><option value="jewellery">{{t('jewellery')}}</option><option value="bullion">{{t('bullion')}}</option><option value="pawn">{{t('pawn')}}</option><option value="other">{{t('other')}}</option></select></label><label>{{t('phone')}}<input name="phone" [(ngModel)]="details['phone']" required></label></div><details class="extras"><summary>{{t('optionalDetails')}}</summary><div class="fields"><label *ngFor="let field of optionalFields">{{t(field.key, field.label)}}<input [name]="field.key" [(ngModel)]="details[field.key]"></label></div></details><h3>{{t('shopAddress')}}</h3><div class="fields"><label *ngFor="let field of addressFields">{{t(field.key, field.label)}}<input [name]="field.key" [(ngModel)]="address[field.key]" [required]="field.required"></label></div><button [disabled]="busy">{{t('btnSubmit')}}</button></form>
</section>

<div class="business-history">
<details class="acc-card history">
  <summary>{{t('bizTitle')}} <span>{{a.businesses.length}}</span></summary>
  <p class="acc-empty" *ngIf="!a.businesses.length">{{t('noBiz')}}</p><article class="acc-item" *ngFor="let b of a.businesses"><div class="acc-item-top"><b>{{b.business_name | titlecase}}</b><span class="chip" [class.ok]="b.business_status==='active'">{{b.business_status}}</span></div><div class="acc-chips"><span class="chip">{{b.membership_role}}</span><span class="chip" [class.ok]="b.access_allowed" [class.bad]="!b.access_allowed">{{b.access_allowed?t('allowed'):t('unavailable')}}</span></div><p class="acc-note" *ngIf="b.legacy_access">{{t('legacy')}}</p><button *ngIf="b.legacy_access && a.is_password_session && a.has_verified_password_account && b.membership_role==='owner' && b.access_allowed" (click)="migrate(b.business_id)" [disabled]="busy">{{t('btnMigrate')}}</button></article>
</details>
<details class="acc-card history">
  <summary>{{t('appsTitle')}} <span>{{a.applications.length}}</span></summary>
  <p class="acc-empty" *ngIf="!a.applications.length">{{t('noApps')}}</p><article class="acc-item" *ngFor="let item of a.applications"><div class="acc-item-top"><b>{{item.business_name | titlecase}}</b><span class="chip" [class.ok]="item.status==='approved'" [class.warn]="item.status==='pending'" [class.bad]="item.status==='rejected'">{{item.status | titlecase}}</span></div><p class="acc-note" *ngIf="item.rejection_reason">{{item.rejection_reason}}</p><button *ngIf="item.status==='pending'" (click)="cancel(item.application_id)" [disabled]="busy">{{t('btnCancel')}}</button></article>
</details>
</div>
</ng-container>


<section *ngIf="a.platform_admin_access" class="dashboard" aria-label="Business administration">
  <section class="rate-tools">
    <div class="overview">
      <div>
        <h2>Market rates</h2>
        <p>Fetch live gold and silver prices and notify subscribers.</p>
      </div>
      <button type="button" (click)="refreshMarket()" [disabled]="busy || refreshingRates">
        {{refreshingRates ? 'Updating rates…' : 'Update rates & notify'}}
      </button>
    </div>
    <p class="result" role="status" *ngIf="rateResult">{{rateResult}}</p>
    <details (toggle)="adminRatesOpen = adminRates.open" #adminRates>
      <summary>{{adminRatesOpen ? 'Hide prices' : 'View current prices'}}</summary>
      <app-rates *ngIf="adminRatesOpen && !refreshingRates" [embedded]="true" [personal]="true"></app-rates>
    </details>
  </section>
  <div class="overview">
    <h2>Business overview</h2>
    <button class="outline" (click)="loadAdmin()" [disabled]="busy">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1"/></svg>
      Reload list
    </button>
  </div>
  <dl class="metrics acc-card">
    <div><dt>Total businesses</dt><dd>{{adminBusinesses.length}}</dd></div>
    <div><dt>Active</dt><dd class="positive">{{activeBusinessCount}}</dd></div>
    <div><dt>Suspended</dt><dd>{{suspendedBusinessCount}}</dd></div>
    <div><dt>Pending applications</dt><dd class="pending">{{pendingApplicationCount}}</dd></div>
  </dl>
  <section class="directory">
    <div class="switcher" role="group" aria-label="Manage businesses">
      <button [attr.aria-pressed]="!showApplications" (click)="showApplications=false">Businesses</button>
      <button [attr.aria-pressed]="showApplications" (click)="showApplications=true">Applications
        <span *ngIf="pendingApplicationCount" [attr.aria-label]="pendingApplicationCount+' pending'">{{pendingApplicationCount}}</span>
      </button>
    </div>
    <div class="filters">
      <input type="search" aria-label="Search by business name" placeholder="Search by business name" [(ngModel)]="adminSearch">
      <select *ngIf="showApplications" aria-label="Application status" [(ngModel)]="applicationFilter">
        <option value="">All applications</option><option value="pending">Pending</option>
        <option value="approved">Approved</option><option value="rejected">Rejected</option><option value="cancelled">Cancelled</option>
      </select>
      <select *ngIf="!showApplications" aria-label="Business status" [(ngModel)]="businessFilter">
        <option value="">All businesses</option><option value="active">Active</option><option value="suspended">Suspended</option>
      </select>
    </div>
    @if (!showApplications) {
      @for (b of visibleBusinesses; track b.business_id || b.id) {
        <article>
          <div class="row">
            <div><h3>{{b.business_name | titlecase}}</h3>
              <small>{{b.active_members}} active {{b.active_members == 1 ? 'member' : 'members'}}</small>
            </div>
            <span class="badge" [attr.data-status]="b.status">{{b.status | titlecase}}</span>
            @if (b.status==='active'||b.status==='suspended') {
              <button class="outline" [attr.aria-expanded]="editing===b" (click)="editing=editing===b?null:b">
                {{editing===b?'Cancel':'Manage access'}}
              </button>
            }
          </div>
          @if (editing===b) {
            <div class="decision">
              <label>{{b.status==='active'?'Reason for suspension':'Reason for reactivation'}} (at least 5 characters)
                <input [(ngModel)]="reasons[b.business_id || b.id || '']">
              </label>
              <button [class.danger]="b.status==='active'" (click)="changeStatus(b)"
                [disabled]="busy || (reasons[b.business_id || b.id || '']||'').trim().length < 5">
                {{b.status==='active'?'Suspend access':'Restore access'}}
              </button>
            </div>
          }
        </article>
      } @empty { <p *ngIf="!busy && !error">No businesses found.</p> }
    } @else {
      @for (item of visibleApplications; track item.application_id) {
        <article>
          <div class="row">
            <h3>{{item.business_name | titlecase}}</h3>
            <span class="badge" [attr.data-status]="item.status">{{item.status | titlecase}}</span>
            @if (item.status==='pending') {
              <button class="outline" [attr.aria-expanded]="editing===item" (click)="editing=editing===item?null:item">
                {{editing===item?'Cancel':'Review'}}
              </button>
            }
          </div>
          <p *ngIf="item.rejection_reason">Rejection reason: {{item.rejection_reason}}</p>
          @if (editing===item && item.status==='pending') {
            <div class="decision">
              <label>Reason for rejection (only if rejecting, at least 5 characters)
                <input [(ngModel)]="reasons[item.application_id]">
              </label>
              <button class="danger" (click)="reject(item.application_id)"
                [disabled]="busy || (reasons[item.application_id]||'').trim().length < 5">Reject</button>
              <button (click)="approve(item.application_id)" [disabled]="busy">Approve</button>
            </div>
          }
        </article>
      } @empty { <p *ngIf="!busy && !error">No applications found.</p> }
    }
  </section>
</section>
</ng-container><app-developer-credit /></section></main>`})
export class AccountComponent implements OnInit {
private securityOpen: boolean | null = null;
get securityExpanded(): boolean {
  return this.securityOpen ?? false;
}
toggleSecurity(): void {
  this.securityOpen = !this.securityExpanded;
  if (!this.securityOpen) this.verificationPassword = '';
}

adminRatesOpen = false;
refreshingRates = false;
rateResult = '';
async refreshMarket() {
  if (!this.access?.platform_admin_access || this.refreshingRates || this.busy) return;
  if (!confirm('Fetch live prices using up to two Nebula credits? A successful update will notify all subscribed devices, even if prices are unchanged.')) return;
  this.refreshingRates = true;
  this.rateResult = '';
  try {
    const { data, error } = await this.api.client.functions.invoke('nebula-rate-sync', { body: { mode: 'manual' } });
    if (error) {
      const status = error.context?.status;
      if (status === 403 || status === 401) this.rateResult = 'Sign in again with an administrator account.';
      else if (status === 502) this.rateResult = 'The rate update failed. Check the provider and sync logs.';
      else throw error;
    } else if (data?.outcome === 'skipped') {
      const messages: Record<string,string> = {
        scheduled_refresh_due: 'An automatic update is due shortly. Please wait for it to finish.',
        minimum_interval_not_reached: 'Please allow at least 10 minutes between updates.',
        sync_already_running: 'A rate update is already in progress.',
        provider_disabled: 'The rate provider is disabled.'
      };
      this.rateResult = messages[data.reason] || 'No update was made. Check the sync logs.';
    } else if (data?.outcome === 'success') {
      const alert = data.notification;
      const summary = alert?.outcome === 'no_devices' ? 'No subscribed devices were found.'
        : alert?.outcome === 'sent' || alert?.outcome === 'partial'
        ? 'Firebase accepted alerts for ' + alert.delivered + ' of ' + alert.recipients + ' devices.'
        : 'Notification delivery failed. Check the alert logs.';
      this.rateResult = 'Rates updated. ' + summary;
    } else throw new Error();
  } catch {
    this.rateResult = 'Could not confirm the update. Check the latest prices before trying again.';
  } finally {
    this.refreshingRates = false;
    this.cdr.markForCheck();
  }
}
showApplications = false;
adminSearch = '';
applicationFilter = '';
businessFilter = '';
editing: Application | AdminBusiness | null = null;

private matches(row: AdminBusiness | Application, status: string) {
  return (!status || row.status === status) &&
    (row.business_name || '').toLowerCase().includes(this.adminSearch.trim().toLowerCase());
}
get visibleBusinesses() {
  return this.adminBusinesses.filter(b => this.matches(b, this.businessFilter));
}
get visibleApplications() {
  return this.adminApplications.filter(a => this.matches(a, this.applicationFilter))
    .sort((a,b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
}

get registrationStatus() {
  if (this.access?.applications.some(item => item.status === 'pending')) return 'pendingRegistration';
  if (this.access?.businesses.length) return 'existingRegistration';
  return 'registrationUnavailable';
}
registrationOpen = false;
toggleRegistration(panel: HTMLElement) {
  this.registrationOpen = !this.registrationOpen;
  if (!this.registrationOpen) return;
  this.cdr.detectChanges();
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'start' });
}

get activeBusinessCount(): number {
    return this.adminBusinesses.filter(
        b => b.status === 'active'
    ).length;
}

get suspendedBusinessCount(): number {
    return this.adminBusinesses.filter(
        b => b.status === 'suspended'
    ).length;
}

get pendingApplicationCount(): number {
    return this.adminApplications.filter(
        a => a.status === 'pending'
    ).length;
}

 access:AccountAccess|null=null; busy=false; error=''; notice=''; verificationPassword='';
 details:Record<string,string>={business_name:'',contact_name:'',business_type:'jewellery',phone:''}; address:Record<string,string>={};
 optionalFields=[['legal_name','Legal name'],['tagline','Tagline'],['established_year','Established year'],['alternate_phone','Alternate mobile'],['whatsapp_number','WhatsApp'],['business_email','Business email'],['website','Website'],['gst_number','GSTIN'],['pan_number','PAN'],['bis_registration_number','BIS registration'],['trade_licence_number','Trade licence']].map(([key,label])=>({key,label}));
 addressFields=[['shop_number','Shop number'],['building_name','Building'],['street','Street'],['landmark','Landmark'],['locality','Locality'],['city','City'],['district','District'],['state','State'],['postal_code','PIN code']].map(([key,label],i)=>({key,label,required:i>=4}));
 adminApplications:Application[]=[];adminBusinesses:AdminBusiness[]=[];reasons:Record<string,string>={};
 constructor(public auth:AuthService,private api:AccountAccessService,private cdr:ChangeDetectorRef,public ui:UiPrefsService,public push:RatePushService,private route:ActivatedRoute){}
 t(key:string,fallback?:string){const v=copyText(ACCOUNT_COPY,this.ui.language,key);return v===key&&fallback?fallback:v;}
 get needsLegacyPasswordVerification():boolean{return !!this.access&&!this.access.is_password_session&&this.access.has_verified_password_account&&this.access.businesses.some(b=>b.legacy_access&&b.membership_role==='owner'&&b.access_allowed);}
 ngOnInit(){void this.initialize();}
 async initialize(){const userId=this.auth.user?.id;const landingAccess=userId?this.api.takeLandingAccess(userId):null;if(landingAccess)this.access=landingAccess;await new Promise<void>(resolve=>setTimeout(resolve,0));await this.refresh();}
 async run(action:()=>Promise<void>){if(this.busy)return;this.busy=true;this.error='';this.notice='';try{await action();}catch(e){this.error=(e as {message?:string})?.message||'Request failed';}finally{this.busy=false;this.cdr.markForCheck();}}
 async reload(){
   const a=await this.api.load();
   if(a.user_id!==this.auth.user?.id)throw new Error('Session changed. Sign in again.');
   this.access=a;
   if(a.platform_admin_access){await this.adminReload();return;}
   this.adminApplications=[];this.adminBusinesses=[];
   if(this.route.snapshot.queryParamMap.get('register')==='1' && a.can_apply_for_business){
     this.registrationOpen=true;
     this.cdr.detectChanges();
     document.getElementById('registration')?.scrollIntoView({block:'start'});
   }else void this.push.maybeRemind(a);
 }
 refresh(){return this.run(()=>this.reload());}
 signOut(){return this.run(()=>this.auth.signOut());}
 verify(){return this.run(async()=>{try{const id=this.auth.user?.id,email=this.auth.user?.email;if(!id||!email)throw new Error('Email account required');await this.auth.signInWithPassword(email,this.verificationPassword);if(this.auth.user?.id!==id){this.access=null;await this.auth.signOut();throw new Error('Account ID changed; migration stopped.');}await this.reload();this.notice=this.access?.has_verified_password_account&&this.access?.is_password_session?'Password login verified on the same account.':'Password login completed, but backend eligibility is not yet satisfied. Legacy access remains unchanged.';}finally{this.verificationPassword='';}});}
 migrate(id:string){if(!confirm('Disable Google business access for this workspace? Personal Google access remains available.'))return;return this.run(async()=>{const {error}=await this.api.client.rpc('ss_complete_legacy_password_migration',{p_business_id:id});if(error)throw error;await this.reload();this.notice='Migration completed.';});}
 submitApplication(){return this.run(async()=>{
   if (!this.access?.can_apply_for_business) throw new Error(this.t(this.registrationStatus));
   const {error}=await this.api.client.rpc('ss_submit_business_application',{p_details:{...this.details,address:{...this.address,country:'India'}} as Json});if(error)throw error;this.details={business_name:'',contact_name:'',business_type:'jewellery',phone:''};this.address={};await this.reload();this.notice='Application submitted for approval. Refresh access after approval.';});}
 cancel(id:string){if(!confirm('Cancel this pending application?'))return;return this.run(async()=>{const {error}=await this.api.client.rpc('ss_cancel_business_application',{p_application_id:id});if(error)throw error;await this.reload();});}
 async adminReload(){if(!this.access?.platform_admin_access)throw new Error('Super Admin authorization required');const {data,error}=await this.api.client.rpc('ss_admin_list_businesses',{});if(error)throw error;this.adminBusinesses=(data||[]) as unknown as AdminBusiness[];const result=await this.api.client.from('ss_business_applications').select('id,business_name,status,rejection_reason').order('created_at',{ascending:false});if(result.error)throw result.error;this.adminApplications=(result.data||[]).map(x=>({application_id:x.id,business_name:x.business_name,status:x.status,rejection_reason:x.rejection_reason}));}
 loadAdmin(){return this.run(()=>this.adminReload());}
 approve(id:string){if(!confirm('Approve this application and create a business workspace?'))return;return this.run(async()=>{const {error}=await this.api.client.rpc('ss_approve_business_application',{p_application_id:id});if(error)throw error;await this.adminReload();});}
 reject(id:string){if(!confirm("Reject this business application?"))return;return this.run(async()=>{const {error}=await this.api.client.rpc('ss_reject_business_application',{p_application_id:id,p_reason:this.reasons[id]||''});if(error)throw error;await this.adminReload();});}
 changeStatus(b:AdminBusiness){const id=b.business_id||b.id;if(!id||!confirm((b.status==='active'?'Suspend access for ':'Restore access for ')+b.business_name+'?'))return;return this.run(async()=>{const {error}=await this.api.client.rpc('ss_admin_set_business_status',{p_business_id:id,p_new_status:b.status==='active'?'suspended':'active',p_reason:this.reasons[id]||''});if(error)throw error;await this.adminReload();});}
}
