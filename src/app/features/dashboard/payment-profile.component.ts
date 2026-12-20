import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, Input, OnChanges, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountAccessService } from '../../core/auth/account-access.service';
import type { BusinessWorkspace } from './workspace.service';

const blank = () => ({qr:'', upi:'', beneficiary:'', bank:'', account_no:'', ifsc:''});

@Component({
 selector:'app-payment-profile', standalone:true, imports:[CommonModule,FormsModule],
 template:`
 <button type="button" class="launch" title="Payment QR" aria-label="Payment QR" (click)="open()">
   <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path fill-rule="evenodd" d="M2 2h8v8H2zm2 2v4h4V4zm10-2h8v8h-8zm2 2v4h4V4zM2 14h8v8H2zm2 2v4h4v-4z"/>
    <path d="M5 5h2v2H5zm12 0h2v2h-2zM5 17h2v2H5zm8-5h3v4h-3zm5 0h4v2h-4zm-1 4h3v3h-3zm-5 2h3v4h-3zm5 2h5v2h-5zm4-4h1v2h-1z"/>
   </svg>
 </button>
 <dialog #panel aria-labelledby="paymentTitle" (close)="reset()" data-no-translate>
   <header><div><small>Receive payment</small><h2 id="paymentTitle">{{shop.name | titlecase}}</h2></div>
     <button type="button" aria-label="Close payment details" (click)="panel.close()">×</button></header>
   @if (loading) { <p role="status">Loading payment details…</p> }
   @if (error) { <p role="alert">{{error}}</p> }
   @if (ready) {
     @if (draft.qr) { <img [src]="draft.qr" alt="Payment QR code for {{shop.name}}"> }
     @if (editing) {
       <form (ngSubmit)="save()" #form="ngForm">
         <label>{{draft.qr ? 'Replace QR image' : 'Upload payment QR'}} <input type="file" accept="image/png,image/jpeg,image/webp" (change)="choose($event)"></label>
         @if (draft.qr) { <button type="button" (click)="draft.qr=''">Remove image</button> }
         <label>UPI ID<input name="upi" maxlength="120" pattern="[a-zA-Z0-9._\\-]+@[a-zA-Z0-9]+" [(ngModel)]="draft.upi" placeholder="shop@bank"></label>
         <label>Account holder<input name="holder" maxlength="100" [(ngModel)]="draft.beneficiary"></label>
         <label>Bank name<input name="bank" maxlength="100" [(ngModel)]="draft.bank"></label>
         <label>Account number<input name="number" inputmode="numeric" pattern="[0-9]{6,24}" [(ngModel)]="draft.account_no"></label>
         <label>IFSC<input name="ifsc" pattern="[a-zA-Z]{4}0[a-zA-Z0-9]{6}" maxlength="11" [(ngModel)]="draft.ifsc"></label>
         <p>Use a payment QR only. Check the payee in your UPI app before sharing. Never enter a PIN or OTP.</p>
         @if (form.invalid) { <p role="alert">Check the UPI ID, account number or IFSC format.</p> }
         <footer><button type="button" [disabled]="saving" (click)="cancel()">Cancel</button><button class="primary" [disabled]="saving || reading || form.invalid">{{saving?'Saving…':'Save details'}}</button></footer>
       </form>
     } @else {
       @if (!draft.qr && !draft.upi && !draft.account_no) { <p>Payment details haven’t been added yet.</p> }
       @if (draft.upi) { <small>UPI ID</small><strong>{{draft.upi}}</strong> }
       @if (draft.account_no) {
         <details><summary>Bank transfer details</summary>
           <small>Account holder</small><strong>{{draft.beneficiary}}</strong>
           <small>Bank</small><strong>{{draft.bank}}</strong>
           <small>Account number</small><strong>{{draft.account_no}}</strong>
           <small>IFSC</small><strong>{{draft.ifsc}}</strong>
         </details>
       }
       @if (draft.qr || draft.upi) { <p>Confirm the payee name before paying.</p> }
       @if (shop.role==='owner') { <button (click)="editing=true">{{draft.qr || draft.upi || draft.account_no ? 'Edit payment details' : 'Add payment details'}}</button> }
     }
   }
 </dialog>`,
 styles:[`
 button,summary{cursor:pointer;min-height:44px;padding:10px 14px;font:600 14px 'DM Sans',sans-serif;color:#704506;background:#fff8e8;border:1px solid #dec18b;border-radius:11px}
 .launch{width:44px;display:grid;place-items:center;padding:0}.launch svg{width:21px;height:21px}
 .launch,.primary{background:#805310;color:white;border-color:#805310}
 dialog{box-sizing:border-box;width:min(420px,94vw);max-height:88dvh;overflow:auto;border:1px solid #eadaba;background:#fffefa;color:#30271b;border-radius:20px;text-align:center;padding:20px;margin:auto;overflow-wrap:anywhere}
 dialog::backdrop{background:#20170799}
 header,footer{display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left}
 header{border-bottom:1px solid #eee0c6;padding-bottom:12px;margin-bottom:16px}
 h2{font:700 22px Georgia,serif;margin:4px 0} header button{font-size:22px}
 img{display:block;width:100%;max-height:42dvh;object-fit:contain;background:white;margin:12px auto}
 small,strong{display:block}small{color:#725929} strong{margin:4px 0 14px;user-select:text}
 form{text-align:left} label{display:block;font-size:14px;margin:12px 0;font-weight:600}
 input{box-sizing:border-box;width:100%;margin-top:4px;padding:11px;font-size:16px;color:#30271b;background:white;border:1px solid #ddd0b5;border-radius:9px}
 p{font-size:14px;line-height:1.5} [role=alert]{color:#973527} details{margin:14px 0}summary{margin-bottom:12px}
 `]
})
export class PaymentProfileComponent implements OnChanges {
 @Input({required:true}) shop!:BusinessWorkspace;
 @ViewChild('panel') panel!:ElementRef<HTMLDialogElement>;
 constructor(private api:AccountAccessService,private cd:ChangeDetectorRef){}
 private version=0;
 reading=false;
 private imageVersion=0;
 saved=blank(); draft=blank(); error=''; loading=false; ready=false; editing=false; saving=false;
 ngOnChanges(){this.panel?.nativeElement.close();this.reset();}
 reset(){this.version++;this.saved=blank();this.cancel();this.loading=this.ready=this.saving=false;}
 cancel(){this.imageVersion++;this.reading=false;this.draft={...this.saved};this.editing=false;this.error='';}
 async open(){
   this.reset();const v=this.version;
   this.panel.nativeElement.showModal();this.loading=true;
   try{
     const {data,error}=await this.api.client.from('ss_payment_profiles').select('*').eq('business_id',this.shop.id).maybeSingle();
     if(v!==this.version)return;
     if(error)throw error;
     if(data)this.saved=data;
     this.cancel();this.ready=true;
   }catch{if(v===this.version)this.error='Payment details are unavailable. Please try again later.';}
   finally{if(v===this.version){this.loading=false;this.cd.markForCheck();}}
 }
 async choose(event:Event){
   const input=event.target as HTMLInputElement,file=input.files?.[0];if(!file)return;
   input.value='';this.error='';const version=++this.imageVersion;this.reading=false;
   if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1048576){
     this.error='Choose a PNG, JPEG or WebP image up to 1 MB.';return;
   }
   this.reading=true;
   try{
     const data=await new Promise<string>((resolve,reject)=>{
       const reader=new FileReader();
       reader.onload=()=>resolve(String(reader.result));
       reader.onerror=reject;
       reader.readAsDataURL(file);
     });
     const img=new Image();img.src=data;await img.decode();
     if(version===this.imageVersion)this.draft.qr=data;
   }catch{if(version===this.imageVersion)this.error='Choose a readable QR image.';}
   finally{if(version===this.imageVersion){this.reading=false;this.cd.markForCheck();}}
 }
 async save(){
   if(this.saving||this.reading||this.shop.role!=='owner')return;
   const row={...this.draft,business_id:this.shop.id,ifsc:this.draft.ifsc.toUpperCase()};
   const fields=[row.account_no,row.bank.trim(),row.beneficiary.trim(),row.ifsc];
   if(fields.some(Boolean)&&!fields.every(Boolean)){this.error='Complete all four bank fields or leave them blank.';return;}
   const v=this.version;this.saving=true;
   try{
     const {error}=await this.api.client.from('ss_payment_profiles').upsert(row).select('business_id').single();
     if(error)throw error;
     if(v===this.version){this.saved=row;this.cancel();}
   }catch{if(v===this.version)this.error='Could not save payment details. Check your owner access and try again.';}
   finally{if(v===this.version){this.saving=false;this.cd.markForCheck();}}
 }
}
