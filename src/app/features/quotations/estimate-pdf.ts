import {jsPDF} from 'jspdf';
import {calculate, Estimate, inclusiveRate} from './estimate';
import {formatInr} from '../../core/financial/decimal';

export async function estimatePdf(shop:string,number:number,createdAt:string,q:Estimate){
 const totals=calculate(q);
 const doc=new jsPDF({compress:true});
 const canvas=document.createElement('canvas');
 canvas.width=1240;canvas.height=1754;
 const ctx=canvas.getContext('2d')!;
 const green='#153c2f',gold='#ebca85',ink='#19352e',muted='#536d62';
 const date=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'});
 const paint=(str:string,x:number,y:number,size:number,color=ink,bold=false,right=false,width=1070)=>{
   ctx.font=(bold?'bold ':'')+size+'px sans-serif';
   ctx.textAlign=right?'right':'left';ctx.fillStyle=color;ctx.fillText(str,x,y,width);
 };
 const bar=(y:number,h:number,color:string)=>{ctx.fillStyle=color;ctx.fillRect(0,y,1240,h)};
 let y=0;
 const begin=()=>{
   bar(0,1754,'#fff');bar(0,220,green);bar(220,8,gold);
   paint(shop,80,102,53,'white',true);
   paint('ESTIMATE   /   E-'+number,80,176,29,gold,true);
   paint(date.format(new Date(createdAt)),1160,176,27,'white',false,true);
   paint('PREPARED FOR',80,302,21,muted,true);
   paint(q.customer||'Walk-in',80,349,32,ink,true,false,700);
   paint('VALID THROUGH',1160,302,21,muted,true,true);
   paint(date.format(new Date(q.valid)),1160,349,30,ink,true,true);
   bar(1614,2,'#dfdfd6');
   paint('SwarnaSuraksha   ·   Estimate only, not a tax invoice',80,1680,24,muted);
   paint('Page '+doc.getNumberOfPages(),1160,1680,24,muted,false,true);
   y=430;
 };
 const flush=()=>doc.addImage(canvas,'PNG',0,0,210,297,undefined,'FAST');
 const space=(height:number)=>{if(y+height>1570){flush();doc.addPage();begin()}};
 const write=(value:string,size:number)=>{
   ctx.font=size+'px sans-serif';
   let text='';
   const draw=()=>{space(46);paint(text,80,y,size);y+=46;text=''};
   for(const char of value){
     if(char==='\n'){draw();continue}
     if(ctx.measureText(text+char).width>1065)draw();
     text+=char;
   }
   draw();
 };
 begin();
 q.lines.forEach((item,i)=>{
   space(144);
   write((i+1)+'.  '+item.description+'  ·  '+(item.metal==='gold'?'Gold':'Silver'),32);
   space(78);
   paint(item.grams+' g × '+formatInr(inclusiveRate(item.rate,q.gst))+'/g incl. GST   ·   '+item.making+'% making',80,y,25,muted,false,false,720);
   paint(formatInr(totals.lines[i])+' before GST',1160,y,26,ink,true,true,345);
   y+=36;bar(y,2,'#e5ebe5');y+=65;
 });
 space(226);
 for(const [label,value] of [['Subtotal',totals.net],['GST '+q.gst+'%',totals.tax]]){
   paint(label,80,y,28,muted);paint(formatInr(value),1160,y,28,ink,true,true);y+=49;
 }
 bar(y-22,98,green);paint('TOTAL INCLUDING GST',80,y+40,27,gold,true);
 paint(formatInr(totals.total),1160,y+40,42,'white',true,true,615);y+=146;
 if(q.terms){space(90);paint('TERMS',80,y,22,muted,true);y+=46;write(q.terms,26)}
 flush();return doc;
}
