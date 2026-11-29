// Node check of the browser engine: node tests/test_engine.js
const fs=require('fs'),vm=require('vm');
const ctx={console,setTimeout,clearTimeout,Date,Math,Intl,fetch:()=>Promise.reject('no'),localStorage:undefined,document:{},btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary')};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../src/core.js','utf8')+';this.API={D,Demo,Ind,runModel,diffHoldings,initData,alignSeries,backtest,tickerStats};',ctx);
const {D,Ind,runModel,diffHoldings,initData}=ctx.API;
const ok=(c,m)=>{if(!c){console.log('FAIL',m);process.exitCode=1}else console.log('PASS',m)};
(async()=>{
  await initData(); ok(D.mode==='demo','demo mode without data folder');
  // Indicators on a known series
  const a=[44.34,44.09,44.15,43.61,44.33,44.83,45.10,45.42,45.84,46.08,45.89,46.03,45.61,46.28,46.28];
  const rsi=Ind.rsi(a,14); ok(Math.abs(rsi[14]-70.46)<0.1,'RSI(14) Wilder textbook value ~70.46 got '+rsi[14].toFixed(2));
  const s=Ind.sma([1,2,3,4,5],3); ok(s[2]===2&&s[4]===4,'SMA');
  const b=Ind.boll([1,2,3,4,5],5,2); ok(Math.abs(b.up[4]-(3+2*Math.sqrt(2)))<1e-9,'Bollinger population sd');
  const e=Ind.ema([1,2,3,4,5,6],3); ok(Math.abs(e[2]-2)<1e-9&&Math.abs(e[3]-3)<1e-9,'EMA seeded with SMA');
  for (const [p,label] of [[252,'1Y'],['ytd','YTD'],[1260,'5Y'],['max','Max']]){
    const m={holdings:[{t:'VOO',w:30},{t:'SCHG',w:10},{t:'BND',w:25},{t:'WINN',w:30},{t:'CASH',w:5}],benchmark:'SPY 60, AGG 40',rebalance:'Q'};
    const r=await runModel(m,p);
    const sumC=r.contrib.reduce((x,y)=>x+y.ct,0), sumA=r.contrib.reduce((x,y)=>x+y.act,0);
    ok(Math.abs(sumC-r.sp.R)<1e-9,`${label}: contributions sum to model return (${(sumC*100).toFixed(4)} vs ${(r.sp.R*100).toFixed(4)})`);
    ok(Math.abs(sumA-(r.sp.R-r.sb.R))<1e-9,`${label}: active contributions sum to excess (${(sumA*100).toFixed(4)} vs ${((r.sp.R-r.sb.R)*100).toFixed(4)})`);
    if(label==='Max') ok(r.al.limiter==='WINN','common start set by latest-inception holding: '+r.al.limiter);
  }
  // Proxy splice: WINN starts late; with QQQ as its proxy the model reaches back to the other holdings' start
  { const m={holdings:[{t:'SPY',w:50},{t:'WINN',w:50,proxy:'QQQ'}],benchmark:'SPY',rebalance:'Q'};
    const r=await runModel(m,'max'); const al2=await ctx.API.alignSeries(['SPY','WINN']);
    ok(r.al.dates[0] < al2.dates[0] && r.al.spliced.length===1, `proxy extends history: ${r.al.dates[0]} vs ${al2.dates[0]} without proxy`);
    const w=await ctx.API.alignSeries(['WINN'],{WINN:'QQQ'}); const wq=await ctx.API.alignSeries(['WINN']);
    const k=w.dates.indexOf(wq.dates[0]); ok(Math.abs(w.px.WINN[k]-wq.px.WINN[0])<1e-9, 'spliced series joins exactly at inception'); }
  // Buy-and-hold check: no rebalance => value = sum w_i * growth_i
  const al=await ctx.API.alignSeries(['SPY','AGG']); const i1=al.dates.length-1,i0=i1-500;
  const bt=ctx.API.backtest({SPY:60,AGG:40},al,i0,i1,'N');
  const exp=0.6*al.px.SPY[i1]/al.px.SPY[i0]+0.4*al.px.AGG[i1]/al.px.AGG[i0];
  ok(Math.abs(bt.val[bt.val.length-1]-exp)<1e-9,'buy-and-hold value matches closed form');
  const d=diffHoldings({complete:true,holdings:[{k:'A',w:5,sh:100},{k:'B',w:5,sh:100},{k:'C',w:5,sh:100},{k:'D',w:5,sh:100}]},{complete:true,holdings:[{k:'A',w:5,sh:103},{k:'B',w:5.2,sh:103},{k:'C',w:5,sh:110},{k:'E',w:1,sh:5}]});
  const ty=Object.fromEntries(d.ev.map(x=>[x.k,x.type]));
  ok(Math.abs(d.flow-3)<1e-9&&ty.C==='ADD'&&ty.B==='DRIFT'&&ty.E==='NEW'&&ty.D==='EXIT'&&!ty.A,'JS diff matches Python rules '+JSON.stringify(ty));
})();
