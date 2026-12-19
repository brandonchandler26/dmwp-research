// Daily ledger (Compare › Side by side › Daily ledger): rebuilding it the way Excel would must give the report's numbers.
const fs=require('fs'),vm=require('vm');
const ctx={console,Math,Date,Intl,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{},location:{hash:''},navigator:{},fetch:()=>Promise.reject('no'),addEventListener(){}};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../src/core.js','utf8')+'\n'+fs.readFileSync(__dirname+'/../src/cmpreport.js','utf8')+';this.X={backtest,applyFee,dollarContrib,cmpLedger}',ctx);
const X=ctx.X, ok=(c,m)=>{if(!c){console.log('FAIL',m);process.exitCode=1}else console.log('PASS',m)};
const d=[];for(let t=Date.parse('2025-01-02');d.length<300;t+=864e5){const x=new Date(t);if(x.getUTCDay()%6)d.push(x.toISOString().slice(0,10));}
const px=(a,f)=>d.map((_,i)=>100*Math.exp(a*i+0.02*Math.sin(i*f)));
const al={dates:d,px:{A:px(0.0006,0.7),B:px(0.0002,1.3),C:px(-0.0001,0.4)}};
let bt=X.backtest({A:0.5,B:0.3,C:0.2},al,0,d.length-1,'Q'); bt=X.applyFee(bt,1,'D')||bt;
const L=X.cmpLedger([{m:{name:'Test',rebalance:'Q',fee:1},bt}]).split('\n'), i0=L.indexOf(''), head=L[i0+1].split('\t'), rows=L.slice(i0+2).map(r=>r.split('\t').map(Number));
const T=head.filter(h=>h.endsWith(' weight')).map(h=>h.slice(0,-7)); let V=1,err=0; const tot={};
for(const r of rows){const g=r[2];err=Math.max(err,Math.abs(T.reduce((s,t,k)=>s+r[4+3*k]*r[5+3*k],0)-g),Math.abs(r[1]-V));T.forEach((t,k)=>tot[t]=(tot[t]||0)+r[4+3*k]*r[5+3*k]*V);V*=1+g;}
const dc=X.dollarContrib(bt);
ok(err<1e-9,'each day: SUMPRODUCT(weight, return) = portfolio return, and the start values chain');
ok(T.every(t=>Math.abs(tot[t]-dc.by[t])<1e-9),'each holding\'s contribution = the report\'s "What drove the difference" figure');
ok(Math.abs(rows[rows.length-1][3]-1-dc.net)<1e-9,'last net value − 1 = total return after fees');
