// Audit Dec 19, 2026, second pass (M10, M11, M12): node tests/test_audit_batch3.js
const fs=require('fs'),vm=require('vm');
const el=()=>new Proxy(function(){},{get:(t,k)=>k==='style'||k==='dataset'||k==='classList'?{add(){},remove(){},toggle(){}}:k===Symbol.toPrimitive?()=>'':el(),apply:()=>el(),set:()=>true});
const ctx={console,setTimeout,clearTimeout,setInterval,Date,Math,Intl,URL,Blob,fetch:()=>Promise.reject('no'),localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:el(),location:{hash:'',search:''},navigator:{},addEventListener(){},matchMedia:()=>({matches:false,addEventListener(){}})};
ctx.window=ctx; vm.createContext(ctx);
for(const f of ['core','extras','research','views','fmpx','jeeves','gamma']) vm.runInContext(fs.readFileSync(__dirname+'/../src/'+f+'.js','utf8'),ctx,{filename:f});
const run=s=>vm.runInContext(s,ctx);
const ok=(c,m)=>{if(!c){console.log('FAIL',m);process.exitCode=1}else console.log('PASS',m)};
(async()=>{
  // M11: a month whose year-earlier index was never published gets no 12-month rate (BLS published none for Oct 2026)
  const ef=__dirname+'/../data/macro/econ.json';
  if(!fs.existsSync(ef)){console.log('SKIP: no data in this copy');return}
  const cpi=JSON.parse(fs.readFileSync(ef,'utf8')).series.CPI;
  ctx.__c=cpi; const y=run("typeof cpiYoY==='function'?cpiYoY(__c.d,__c.v):null"); const at=d=>y&&y.v[y.d.indexOf(d)];
  ok(y && !y.d.includes('2026-10-01'), 'M11: no CPI 12-month rate for Oct 2026 (Oct 2025 index never published)');
  ok(y && Math.abs(at('2026-11-01')-3.733)<0.01 && Math.abs(at('2026-09-01')-3.717)<0.01, 'M11: Nov and Sep 2026 still match BLS 3.7%');
  // M10: Jeeves sends a CPI question to CPI and a breakeven question to the breakeven series
  const route=q=>{for(const [re,s] of run('JV_MARKET')) if(re.test(q.toLowerCase())) return s; return null;};
  ok(route('what is CPI inflation doing')?.p.name==='CPI', 'M10: a CPI question is answered with CPI, not the 10-year breakeven');
  ok(route('10 year breakeven inflation')?.p.name==='inflationRate', 'M10: a breakeven question gets the breakeven series');
  // M12: look-through P/E is harmonic for stocks and funds alike (half a stock at P/E 30, half a fund at P/E 25 -> 27.27)
  run(`D.meta.ZZST={type:'EQUITY',pe:30,sector:'Technology'}; D.meta.ZZFD={type:'ETF',pe:25,assets:{stockPosition:100},sectors:{Technology:1}}`);
  const E=await run(`exposures([{t:'ZZST',w:50},{t:'ZZFD',w:50}])`);
  const pe=E.peW/E.pe; ok(Math.abs(pe-27.2727)<0.01, 'M12: mixed stock + fund look-through P/E = 27.27 (got '+pe.toFixed(2)+')');
  // L9: options expire at 4:00 pm New York in summer too (20:00 UTC), not 21:00 UTC
  const t=run('typeof nyClose==="function"?nyClose("2026-07-17"):Date.parse("2026-07-17T16:00:00-05:00")');
  ok(new Date(t).toISOString()==='2026-07-17T20:00:00.000Z','L9: July expiry at 20:00 UTC (got '+new Date(t).toISOString()+')');
})();
// H10 (fourth pass): the stand-in disclosure gives the share of the report period on stand-ins
setTimeout(() => {
  const bt = { dates: ['2021-01-04','2021-01-05','2021-01-06','2021-01-07','2021-01-08'], wd: { WINN: [0.3,0.3,0.3,0.3], SPY: [0.7,0.7,0.7,0.7] } };
  ctx.__bt = bt;
  const sh = run("typeof standinShare==='function'?standinShare(__bt,[{t:'WINN',proxy:'QQQ',until:'2021-01-06'}]):null");
  ok(sh !== null && Math.abs(sh - 0.15) < 1e-9, 'H10: stand-in share of the period = 30% weight x half the days = 15% (got ' + sh + ')');
  const txt = run("typeof standinText==='function'?standinText([{name:'M',bt:__bt}],{spliced:[{t:'WINN',proxy:'QQQ',until:'2021-01-06'}]},['WINN','SMH']):''");
  ok(/15\.0% of M's value/.test(txt) && !/only affects/.test(txt), 'H10: disclosure states the 15.0% and no longer says stand-ins only affect old windows');
}, 50);
