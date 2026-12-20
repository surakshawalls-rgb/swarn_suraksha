const day=86400000;
const offset=19800000;
type Metal='gold'|'silver';
type Prices=Record<'open'|'high'|'low'|'close',number>;
type Summary={time:number,start:number,fxDate:string,gold:Prices,silver:Prices};

export function convert(row:Prices,fx:number,reference:number){
  const {open,high,low,close}=row;
  if(![open,high,low,close,fx,reference].every(n=>Number.isFinite(n)&&n>0) ||
    low>Math.min(open,close)||high<Math.max(open,close)||
    low*fx/31.1035<reference/3||high*fx/31.1035>reference*3)throw new Error('Invalid summary');
  const k=fx/31.1035;
  return {open:open*k,high:high*k,low:low*k,close:close*k};
}

export async function summaries(key:string,last:Record<Metal,number>){
  const time=Math.floor(Date.now()/1000)*1000;
  const response=await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR',
    {redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw new Error('FX unavailable');
  const fx=await response.json();
  const age=time-Date.parse(fx.date);
  if(fx.base!=='USD'||!Number.isFinite(age)||age<0||age>7*day)throw new Error('Invalid FX');
  async function read(metal:Metal,start:number){
    const symbol=metal==='gold'?'XAU':'XAG';
    const res=await fetch('https://api.gold-api.com/ohlc/'+symbol+'?startTimestamp='+start/1000+'&endTimestamp='+time/1000,
      {headers:{'x-api-key':key},signal:AbortSignal.timeout(8000),redirect:'error'});
    if(!res.ok)throw new Error('OHLC status '+res.status);
    const row=await res.json();
    if(row.currency && row.currency!=='USD')throw new Error('Unexpected currency');
    return convert(row,fx.rates.INR,last[metal]);
  }
  const starts=[Math.floor((time+offset)/day)*day-offset,time-day,time-7*day,time-30*day];
  const output:Record<string,Summary>={};
  // Two batches of four. Preserve previous good summaries for any failed pairs.
  for(const i of [0,2]){
    if(i)await new Promise(resolve=>setTimeout(resolve,1100));
    await Promise.all([i,i+1].map(async index=>{
      const start=starts[index];
      try{
        const [gold,silver]=await Promise.all([read('gold',start),read('silver',start)]);
        output[index]={gold,silver,time,start,fxDate:fx.date};
      }catch(e){console.warn('OHLC pair unavailable',index,e instanceof Error && e.message.startsWith('OHLC status')?e.message:'invalid response');}
    }));
  }
  return output;
}
