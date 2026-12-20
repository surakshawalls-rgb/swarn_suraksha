import { DeveloperCreditComponent } from './developer-credit.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AccountAccessService } from '../../core/auth/account-access.service';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LOGIN_COPY, copyText } from '../../core/ui/auth-copy';
import { AppLanguage, UiPrefsService } from '../../core/ui/ui-prefs.service';

@Component({standalone:true, imports: [DeveloperCreditComponent, CommonModule,FormsModule,RouterLink], styleUrls:['./login-premium.scss'],
styles: [`
.sign-in {
  --ink: #38270e;
  --muted: #715f43;
  --line: #e8d9b8;
  --gold-dark: #764708;
  background: var(--sw-gold-canvas);
  padding: calc(18px + env(safe-area-inset-top, 0px)) 16px calc(16px + env(safe-area-inset-bottom, 0px));
  .ss-login-container { min-width: 0; }
  .ss-login-header { flex-direction: row; gap: 10px; text-align: left; margin-bottom: 18px; }
  .ss-brand { margin: 0; font: bold 22px Georgia, serif; }
  .ss-eyebrow { font-size: 9px; letter-spacing: .09em; }
  .language-menu {
    position: relative;
    display: flex;
    margin-left: auto;
    align-items: center;
    background: #fffaf0;
    border: 1px solid #d9bc80;
    border-radius: 22px;
    color: #704508;
  }
  .language-menu svg { position: absolute; left: 12px; pointer-events: none; }
  .language-menu select {
    background: transparent;
    color: inherit;
    border: none;
    border-radius: inherit;
    min-height: 42px;
    padding: 0 6px 0 34px;
    font: 600 13px 'DM Sans', sans-serif;
    cursor: pointer;
  }
  .language-menu:focus-within { outline: 2px solid #946012; }
  .ss-card {
    padding: 18px clamp(16px, 5vw, 26px) 10px;
    border: 1px solid var(--line);
    border-radius: 20px;
    box-shadow: 0 10px 32px #81510b1c;
  }
  .login-heading, .password-row, .account-links {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 2px 8px;
    flex-wrap: wrap;
  }
  .login-heading { margin-bottom: 14px; }
  .login-heading h1 { font-size: 23px; text-align: left; }
  .mode-switch {
    min-height: 40px;
    border-radius: 10px;
    padding: 0 12px;
    color: #724609;
    background: #fff1cc;
    font: 700 13px 'DM Sans', sans-serif;
    cursor: pointer;
  }
  .mode-switch:hover { background: #f7e2a4; }
  .ss-subtitle { text-align: left; margin: 0 0 16px; }
  .ss-google, .ss-primary { min-height: 46px; border-radius: 10px; box-shadow: none; }
  .ss-primary { background: var(--sw-gold-action); margin: 2px 0 0; }
  .ss-primary:hover:not(:disabled) { background: #704305; }
  .ss-divider { margin: 14px 0; }
  .ss-form input { min-height: 46px; border-radius: 10px; font-size: 16px; background: #fffdf8; }
  .ss-form input:focus { border-color: #986818; box-shadow: 0 0 0 3px #9868181c; }
  #ss-email { margin-bottom: 2px; }
  .password-row label { margin: 0; }
  .account-links { margin-top: 6px; }
  .ss-link {
    display: inline-flex;
    align-items: center;
    min-height: 42px;
    text-decoration: none;
    color: #754909;
    font-size: 13px;
  }
  .ss-link:hover { text-decoration: underline; }
  .rates-link {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 13px 18px;
    border-radius: 14px;
    border: 1px solid #e5dcc5;
    background: #fffbf1;
    margin-top: 12px;
    text-decoration: none;
    color: #694914;
    font-weight: 700;
    font-size: 15px;
  }
  .rates-link small { display: block; margin-top: 3px; color: #655e50; font-size: 12px; font-weight: 400; }
  .rates-link span:last-child { margin-left: auto; font-size: 21px; }
  :is(button,a):focus-visible { outline: 3px solid #a77f34; outline-offset: 2px; }
}
@media (max-width: 540px) {
  .sign-in {
    place-items: start center;
    padding: calc(env(safe-area-inset-top, 0px) + clamp(16px, 4vh, 48px)) 16px calc(12px + env(safe-area-inset-bottom, 0px));
    background: radial-gradient(ellipse 90% 38% at 50% 0%, #f9df9b, transparent), linear-gradient(#fff6de, #faf6ee 72%);
    .ss-login-header {
      position: relative;
      flex-direction: column;
      text-align: center;
      gap: 10px;
      margin-bottom: 22px;
    }
    .sw-coin { width: 64px; height: 64px; }
    .ss-brand { font-size: 28px; letter-spacing: -.5px; }
    .ss-eyebrow { margin-top: 6px; font-size: 10px; letter-spacing: .13em; color: #785414; }
    .language-menu { position: absolute; right: 0; top: 0; background: #fffcf4cc; }
    .language-menu select { min-height: 42px; padding-left: 28px; font-size: 13px; }
    .language-menu svg { left: 8px; }
    .ss-card { padding: 18px clamp(16px, 5vw, 24px) 8px; box-shadow: 0 8px 26px #67441512; }
    .login-heading { margin-bottom: 18px; }
    .login-heading h1 { font-size: 25px; }
    .mode-switch { min-height: 44px; background: transparent; box-shadow: inset 0 0 0 1px #e4d2aa; border-radius: 24px; }
    .ss-form label, .ss-link { font-size: 14px; }
    .ss-link { min-height: 44px; }
    .ss-divider { margin: 18px 0; }
    .ss-form input, .ss-google, .ss-primary { min-height: 50px; }
    .ss-form input::placeholder { color: #837763; }
    .ss-primary:disabled { opacity: 1; background: #816332; color: white; }
    .ss-primary:not(:disabled) { box-shadow: 0 4px 10px #87580830; }
    .account-links { margin-top: 12px; border-top: 1px solid #f0e7d6; padding-top: 4px; justify-content: space-around; }
    .account-links button { color: #665842; font-weight: 500; }
    .rates-link { padding: 16px 18px; margin-top: 16px; border-radius: 16px; background: #fffcf4; }
    .rates-link small { font-size: 13px; }
  }
}
@media (max-width: 370px) {
  .sign-in .language-menu select { width: 44px; color: transparent; padding: 0; }
  .sign-in .language-menu option { color: #38270e; }
  .sign-in .language-menu svg { left: 13px; }
  .sign-in .account-links { flex-direction: column; }
}
@media (max-width: 540px) and (max-height: 760px) {
  .sign-in {
    padding-top: calc(12px + env(safe-area-inset-top, 0px));
    .ss-login-header { gap: 6px; margin-bottom: 14px; }
    .sw-coin { width: 48px; height: 48px; }
    .ss-brand { font-size: 24px; }
    .ss-eyebrow { display: none; }
    .ss-divider, .login-heading { margin-bottom: 12px; }
    .ss-card { padding-top: 12px; }
  }
}
`],
template:`
<main class="ss-login-page sign-in" data-no-translate>
  <div class="ss-login-container">

    <header class="ss-login-header">
      <a routerLink="/" aria-label="Home"><img class="sw-coin" src="/swarna-coin.svg" width="50" height="50" alt=""></a>
      <div><div class="ss-brand">SwarnaSuraksha</div>
      <div class="ss-eyebrow">{{t('tagline')}}</div></div>

      <label class="language-menu">
        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7">
          <circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>
        </svg>
        <select [attr.aria-label]="t('language')" [ngModel]="ui.language" (ngModelChange)="ui.setLanguage($event)">
          <option *ngFor="let l of langs" [value]="l.code">{{l.label}}</option>
        </select>
      </label>
    </header>

    <section class="ss-card" aria-labelledby="ss-login-title">

      <div class="login-heading">
        <h1 id="ss-login-title">{{t(adminMode ? 'adminLogin' : 'titleLogin')}}</h1>
        <button class="mode-switch" type="button" [disabled]="busy" (click)="switchMode()">
          {{t(adminMode ? 'regularLogin' : 'adminLogin')}}
        </button>
      </div>
      <p *ngIf="adminMode" class="ss-subtitle">{{t('adminHelp')}}</p>

      <div class="ss-alert error" role="alert" *ngIf="error">{{error}}</div>
      <div class="ss-alert success" role="status" *ngIf="notice">{{notice}}</div>

      <button *ngIf="!adminMode" type="button" class="ss-google" (click)="google()" [disabled]="busy">
        <svg viewBox="0 0 48 48" class="ss-google-icon" aria-hidden="true">
          <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-14.9z"/>
          <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.6l-6.6-5c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44z"/>
          <path fill="#FBBC05" d="M12.6 27.9a12 12 0 0 1 0-7.8v-5.2H5.8a20 20 0 0 0 0 18.2z"/>
          <path fill="#EA4335" d="M24 11.7c3 0 5.6 1 7.7 3l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.8 14.9l6.8 5.2C14.2 15.3 18.7 11.7 24 11.7z"/>
        </svg>
        <span>{{t('google')}}</span>
      </button>

      <div *ngIf="!adminMode" class="ss-divider" role="separator"><span>{{t('divider')}}</span></div>

      <form #loginForm="ngForm" (ngSubmit)="submit()" class="ss-form">

        <label for="ss-email">{{t('emailLabel')}}</label>
        <input id="ss-email" type="email" name="email" [(ngModel)]="email"
               [placeholder]="t('emailPh')" required email autocomplete="username">

        <div class="password-row">
          <label for="ss-password">{{t('passLabel')}}</label>
          <a class="ss-link" routerLink="/forgot-password" [queryParams]="email.trim() ? {email: email.trim()} : null">{{t('resetLink')}}</a>
        </div>
        <input id="ss-password" type="password" name="password" [(ngModel)]="password"
               [placeholder]="t('passPh')" required
               autocomplete="current-password">

        <button type="submit" class="ss-primary" [disabled]="busy || !loginForm.valid">
          {{busy ? t('wait') : t(adminMode ? 'adminSubmit' : 'btnLogin')}}
        </button>

      </form>

      <div class="account-links" *ngIf="!adminMode">
        <a class="ss-link" routerLink="/create-account" [state]="{email: email.trim()}">{{t('toRegister')}}</a>
        <button type="button" class="ss-link" (click)="resend()" [disabled]="busy || !loginForm.controls['email']?.valid">
          {{t('resend')}}
        </button>
      </div>
    </section>

    <a class="rates-link" routerLink="/personal">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <path d="M3 19h18M3 15l6-6 4 4 8-9m-7 0h7v7"/>
      </svg>
      <span>{{t('guestRates')}}<small>{{t('guestHint')}}</small></span>
      <span aria-hidden="true">→</span>
    </a>
    <app-developer-credit />

  </div>
</main>
`})
export class LoginComponent implements OnInit {
 adminMode = false;
 switchMode() {
   this.adminMode = !this.adminMode;
   this.password = this.error = this.notice = '';
 }
 email=''; password=''; busy=false; error=''; notice='';
 readonly langs:{code:AppLanguage;label:string}[]=[{code:'en',label:'English'},{code:'hinglish',label:'Hinglish'},{code:'hi',label:'हिन्दी'}];
 constructor(private cdr:ChangeDetectorRef,private auth:AuthService,private supabase:SupabaseService,private router:Router,private route:ActivatedRoute,private access:AccountAccessService,public ui:UiPrefsService){}
 t(key:string){return copyText(LOGIN_COPY,this.ui.language,key);}
 async ngOnInit(){this.adminMode=this.route.snapshot.queryParamMap.get("mode")==="admin";try{this.email=this.route.snapshot.queryParamMap.get('email')||history.state?.email||'';this.error=this.route.snapshot.queryParamMap.get('error_description')||''; await this.auth.initialize();const user=this.auth.user;if(user)await this.router.navigateByUrl(await this.access.landingPath(user.id),{replaceUrl:true});}catch(e){this.error=this.message(e);}}
 message(e:unknown){const authError=e as {code?:string;status?:number;message?:string};if(authError?.code==='over_email_send_rate_limit'||(authError?.status===429&&authError?.message?.toLowerCase().includes('email rate limit')))return this.t('rateLimit');return authError?.message||'Request failed';}
 async google(){this.busy=true;this.error='';try{await this.auth.signInWithGoogle();}catch(e){this.error=this.message(e);this.busy=false;this.cdr.markForCheck();}}
 async submit() {
   if (this.busy || !this.email.trim() || !this.password) return;
   this.busy = true;
   this.error = this.notice = '';
   try {
     await this.auth.signInWithPassword(this.email.trim(), this.password);
     const user = this.auth.user;
     if (!user) throw new Error('Sign-in completed without an active user session.');
     if (this.adminMode) {
       const access = await this.access.load();
       if (access.user_id !== user.id || !access.platform_admin_access) {
         await this.auth.endLocalSession();
         this.error = this.t('adminDenied');
         return;
       }
       await this.router.navigateByUrl('/account', {replaceUrl:true});
     } else {
       await this.router.navigateByUrl('/auth/callback', {replaceUrl:true});
     }
   } catch (e) {
     const code = (e as {code?:string})?.code;
     this.error = code === 'email_not_confirmed' ? this.t('confirmEmail')
       : (code === 'invalid_credentials' || (e as Error)?.message === 'Invalid login credentials') ? this.t(this.adminMode ? 'invalidAdmin' : 'invalidLogin') : this.message(e);
   } finally {
     this.password = '';
     this.busy = false;
     this.cdr.markForCheck();
   }
 }
 async resend(){if(this.busy||!this.email.trim())return;this.busy=true;this.error='';this.notice='';try{const client=this.supabase.client;if(!client)throw new Error('Supabase is not configured');const {error}=await client.auth.resend({type:'signup',email:this.email.trim(),options:{emailRedirectTo:this.auth.verificationRedirect}});if(error)throw error;this.notice='Verification request submitted. Check your inbox and spam folder.';}catch(e){this.error=this.message(e);}finally{this.busy=false;this.cdr.markForCheck();}}
}
