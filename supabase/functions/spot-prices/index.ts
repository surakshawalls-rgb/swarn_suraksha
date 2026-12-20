import {createClient} from 'npm:@supabase/supabase-js@2';
import {history} from './history.ts';
import {summaries} from './ohlc.ts';

type Point = { gold:number; silver:number; time:number };
const headers = {'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'};
async function quote(symbol:'XAU'|'XAG') {
  const response = await fetch('https://api.gold-api.com/price/'+symbol+'/INR',
    {signal:AbortSignal.timeout(8000),redirect:'error'});
  if (!response.ok) throw new Error('Provider unavailable');
  const data = await response.json();
  const time = Date.parse(data.updatedAt);
  if (data.currency!=='INR'||data.symbol!==symbol||!Number.isFinite(data.price)||data.price<=0||
      !Number.isFinite(time)||time>Date.now()+60000) throw new Error('Invalid quote');
  return {time,price:data.price/31.1035};
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response(null,{headers});
  if(req.method!=='GET') return new Response(null,{status:405,headers});
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const params=new URL(req.url).searchParams;
  if(params.has('summary')){
    const key=Deno.env.get('GOLD_API_HISTORY_KEY');
    const {data}=await db.from('ss_spot_cache').select('points,ohlc').eq('id',true).single();
    const last=data?.points?.at(-1);
    if(!key||!data||!last)return Response.json({available:false},{status:503,headers});
    if((await db.rpc('ss_claim_ohlc')).data!==true)return Response.json({cached:true},{headers});
    try{
      const updates=await summaries(key,last);
      const count=Object.keys(updates).length;
      if(!count)throw new Error();
      const saved=await db.from('ss_spot_cache').update({ohlc:{...data.ohlc,...updates}}).eq('id',true);
      if(saved.error)throw saved.error;
      return Response.json({count},{headers});
    }catch{return Response.json({available:false},{status:503,headers});}
  }
  if(params.has('history')){
    const {data,error}=await db.from('ss_spot_hourly').select('time,gold,silver')
      .gte('time',Date.now()-30*86400000).order('time').limit(721);
    const key=Deno.env.get('GOLD_API_HISTORY_KEY');
    const last=data?.at(-1);
    if(key && last && (await db.rpc('ss_claim_history')).data===true){
      try{
        const daily=await history(key);
        // Reject mismatched units or currency before replacing the last usable batch.
        if(daily.length && daily.every(p=>p.gold>last.gold/3 && p.gold<last.gold*3 &&
           p.silver>last.silver/3 && p.silver<last.silver*3)){
          const saved=await db.from('ss_spot_cache').update({daily}).eq('id',true);
          if(saved.error)throw saved.error;
        }else throw new Error('Unusable history');
      }catch{console.warn('Daily price history unavailable. Retaining previous data.');}
    }
    const cached=await db.from('ss_spot_cache').select('daily,ohlc').eq('id',true).single();
    return Response.json({points:data??[],daily:cached.data?.daily??[],ohlc:cached.data?.ohlc??{}},{status:error?503:200,headers});
  }
  const {data,error}=await db.rpc('ss_claim_spot');
  if(error||!data) return Response.json({points:[]},{status:503,headers});
  let points:Point[]=data.points;
  let delayed=false;
  if(data.claimed) {
    try {
      const [g,s]=await Promise.all([quote('XAU'),quote('XAG')]);
      const time=Math.min(g.time,s.time);
      if(Math.abs(g.time-s.time)>120000 || time<(points.at(-1)?.time??0)) throw new Error('Stale pair');
      if(time!==(points.at(-1)?.time??0)){
        const next=[...points,{time,gold:g.price,silver:s.price}].slice(-40);
        const saved=await db.from('ss_spot_cache').update({points:next}).eq('id',true).eq('next_fetch',data.lease).select('id').single();
        if(saved.error) throw saved.error;
        points=next;
      }
    } catch { delayed=true; }
  }
  return Response.json({points,delayed},{headers});
});
