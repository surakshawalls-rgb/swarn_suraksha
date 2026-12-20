const test=require('node:test'),assert=require('node:assert/strict');
const ts=require('typescript'),fs=require('fs');
const source=fs.readFileSync('src/app/features/home/home.component.ts','utf8').split('export class HomeComponent')[1];
const js=ts.transpile('class HomeComponent'+source,{target:ts.ScriptTarget.ES2022});
test('spot charts start with 30 days selected',()=>{
 const Home=Function(js+';return HomeComponent')();
 const page=new Home();
 assert.equal(page.ranges[page.range],'30d');
});
test('direct INR quotes, reload cache, hourly history and provider cooldown',async()=>{
 let now=1800000000000,requests=0,limited=false;
 const store=new Map();
 const fetch=async url=>{
   assert.match(url,/^https:\/\/api\.gold-api\.com\/price\/XA[UG]\/INR$/);
   requests++;
   return {ok:!limited,status:limited?429:200,json:async()=>({
     symbol:url.split('/')[4],currency:'INR',price:31103.5,updatedAt:new Date(now).toISOString()
   })};
 };
 const Home=Function('Date','localStorage','fetch','navigator',js+';return HomeComponent')(
   {now:()=>now,parse:Date.parse},{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},fetch,{});
 const create=()=>new Home(null,null,{markForCheck(){}});
 const first=create();
 await first.load();
 assert.equal(requests,2);
 assert.equal(first.latest.gold,1000);
 assert.equal(first.charts[1].low,10000);
 const next=create();
 now+=34000;
 await next.load();
 assert.equal(requests,2);
 assert.deepEqual(next.latest,first.latest);
 now+=1000;
 await next.load();
 assert.equal(requests,4);
 now+=3600000;
 await next.load();
 assert.equal(next.history.length,2);
 limited=true;
 now+=35000;
 await next.load();
 assert.equal(next.delayed,true);
 now+=60000;
 await next.load();
 assert.equal(requests,8);
 assert.equal(next.history.length,2);
});
test('all ranges merge shared observations and prefer live prices for duplicate timestamps',()=>{
 const Home=Function(js+';return HomeComponent')();
 const h=new Home(null,null,{markForCheck(){}});
 const p=(hours,gold)=>({time:h.now-hours*3600000,gold,silver:5});
 h.daily=[p(20*24,1),p(4*24,2)];
 h.shared=[p(10,3),p(3,4),p(0,99)];
 h.points=[p(0,5)];
 for(const range of [0,1,2,3]){
   h.range=range;
   const chart=h.charts[0];
   assert.equal(chart.low,4-range);
   assert.equal(chart.high,5);
   assert.equal(chart.count,2+range);
 }
});
test('OHLC labels, flat ranges, units, bounds and stale fallback',()=>{
 const Home=Function(js+';return HomeComponent')();
 const h=new Home(null,null,{markForCheck(){}});
 h.points=[{time:h.now,gold:105,silver:9}];
 for(let range=0;range<4;range++){
   h.range=range;
   h.ohlc[range]={time:h.now,gold:{open:100,low:90,high:110,close:104},silver:{open:10,low:10,high:10,close:10}};
   const [g,s]=h.charts;
   assert.equal(g.summary.position,75);
   assert.equal(g.summary.change,5);
   assert.equal(s.summary.change,-10);
   assert.equal(s.summary.values[3].price,100);
   assert.equal(s.summary.outside,'Below snapshot low');
   assert.equal(s.summary.position,0);
   h.ohlc[range].time-=5*3600000;
   assert.equal(h.charts[0].summary,null);
 }
});
