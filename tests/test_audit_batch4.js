// Audit Dec 19, 2026, fourth pass (H7): node tests/test_audit_batch4.js
const fs=require('fs'),vm=require('vm');
const ctx={console,Math,Date,Intl,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{},location:{hash:''},navigator:{},fetch:()=>Promise.reject('no')};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../src/core.js','utf8')+';this.X={customSeriesFrom,perfStats,backtest,sd}',ctx);
const X=ctx.X, ok=(c,m)=>{if(!c){console.log('FAIL',m);process.exitCode=1}else console.log('PASS',m)};
// a custom asset valued quarterly, alternating +7% / -6%: about 13.3% a year measured on its own quarterly returns
const pts=[];let v=100;for(let q=0;q<24;q++){const y=2020+Math.floor(q/4),m=[3,6,9,12][q%4];pts.push([`${y}-${String(m).padStart(2,'0')}-${m===3||m===12?31:30}`,v]);v*=q%2?0.94:1.07;}
const days=[];for(let t=Date.parse('2020-03-31');t<=Date.parse('2025-12-31');t+=864e5){const d=new Date(t);if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));}
const s=X.customSeriesFrom({pts},days), qr=pts.slice(1).map((p,i)=>p[1]/pts[i][1]-1), truth=X.sd(qr)*2;
const al={dates:s.d,px:{'#RE':s.ac},lowFreq:['#RE'],lowDays:s.obsDays};
const p=X.perfStats(X.backtest({'#RE':1},al,0,s.d.length-1,'N'),null,0);
ok(Math.abs(p.vol-truth)<0.01 && p.freq==='quarterly', `H7: quarterly-valued asset volatility ${(p.vol*100).toFixed(2)}% vs ${(truth*100).toFixed(2)}% from its valuations (daily basis gave 1.8%)`);
// an ordinary daily series keeps daily statistics
const al2={dates:days.slice(0,300),px:{A:days.slice(0,300).map((_,i)=>100*Math.exp(0.01*Math.sin(i)))}};
const p2=X.perfStats(X.backtest({A:1},al2,0,299,'N'),null,0); ok(p2.freq==='daily','ordinary funds keep daily risk statistics');
// NQ 100/0 3Y, Dec 2026: Summary (trailing) annualized over exactly 3 years, Risk over 3.003 calendar years, so the two
// pages disagreed in the second decimal. A window within 4 days of whole years is annualized over the whole years.
{const d3=days.filter(x=>x>='2022-12-30'&&x<='2025-12-31'), px=d3.map((_,i)=>100*Math.pow(1.5,i/(d3.length-1)));
 const p3=X.perfStats(X.backtest({A:1},{dates:d3,px:{A:px}},0,d3.length-1,'N'),null,0), want=Math.pow(1.5,1/3)-1;
 ok(Math.abs(p3.ann-want)<1e-9, `3-year window annualized over 3 years: ${(p3.ann*100).toFixed(4)}% vs ${(want*100).toFixed(4)}%`);}
