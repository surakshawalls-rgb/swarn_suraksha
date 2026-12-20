const day=86400000;
type Row={day:string;avg_price:number;currency?:string};
type Fx=Record<string,{INR:number}>;
function iso(time:number){return new Date(time).toISOString().slice(0,10);}

export function dailyPairs(gold:Row[],silver:Row[],fx:Fx,end:number){
  const rates=Object.keys(fx).sort();
  function prices(rows:Row[]){
    const map=new Map<string,number>();
    for(const row of rows){
      const date=String(row.day).slice(0,10);
      const stamp=Date.parse(date);
      if(!Number.isFinite(stamp)||iso(stamp)!==date||stamp>=end||stamp<end-30*day)continue;
      const usd=Number(row.avg_price);
      if((row.currency && row.currency!=='USD')||!Number.isFinite(usd)||usd<=0)continue;
      const prior=rates.filter(d=>d<=date).at(-1);
      if(!prior||stamp-Date.parse(prior)>5*day)continue;
      const inr=usd*fx[prior].INR/31.1035;
      if(Number.isFinite(inr)&&inr>0)map.set(date,inr);
    }
    return map;
  }
  const g=prices(gold),s=prices(silver);
  return [...g.keys()].filter(d=>s.has(d)).sort().map(d=>({
    time:Date.parse(d)+day-1,gold:g.get(d)!,silver:s.get(d)!
  }));
}

export async function history(key:string){
  const end=Math.floor(Date.now()/day)*day;
  const start=end-30*day;
  async function read(url:string,headers:Record<string,string>={}){
    const res=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(9000)});
    if(!res.ok)throw new Error('History unavailable');
    return res.json();
  }
  const metal=(symbol:string)=>read('https://api.gold-api.com/history?'+new URLSearchParams({
    symbol,startTimestamp:String(start/1000),endTimestamp:String(end/1000-1),
    groupBy:'day',aggregation:'avg',orderBy:'asc'
  }),{'x-api-key':key});
  const [gold,silver,fx]=await Promise.all([metal('XAU'),metal('XAG'),
    read('https://api.frankfurter.dev/v1/'+iso(start-5*day)+'..'+iso(end-day)+'?base=USD&symbols=INR')]);
  if(fx.base!=='USD')throw new Error('Invalid FX base');
  return dailyPairs(gold,silver,fx.rates,end);
}
