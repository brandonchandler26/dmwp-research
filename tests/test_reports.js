// Verification chunk 10 (Dec 20, 2026): report fee wording and the default fee method. node tests/test_reports.js
const fs=require('fs'),vm=require('vm');
const ctx={console,Math,Date,Intl,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{},location:{hash:''},navigator:{},fetch:()=>Promise.reject('no')};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../src/core.js','utf8')+';this.X={applyFee,feeWindowNote,FEE_DEFAULT}',ctx);
const X=ctx.X, ok=(c,m)=>{if(!c){console.log('FAIL',m);process.exitCode=1}else console.log('PASS',m)};
const days=[];for(let t=Date.parse('2021-12-17');t<=Date.parse('2026-12-18');t+=864e5){const d=new Date(t);if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));}
const r=days.slice(1).map(()=>Math.pow(1.7553,1/(days.length-1))-1), val=[1];r.forEach(x=>val.push(val[val.length-1]*(1+x)));
const flat={dates:days,r,val};
ok(X.FEE_DEFAULT==='QA','the practice default is quarterly in advance');
const a=X.applyFee(flat,1), b=X.applyFee(flat,1,'QA'), c=X.applyFee(flat,1,'');
ok(a.val[a.val.length-1]===b.val[b.val.length-1] && c.val[c.val.length-1]===b.val[b.val.length-1],'no method or a blank method bills quarterly in advance');
const d=X.applyFee(flat,1,'D'); ok(d.val[d.val.length-1]!==b.val[b.val.length-1],'daily accrual is still available');
const note=X.feeWindowNote(b,1);
ok(/took 4\.\d\d% of the portfolio's value: the return was \+75\.\d\d% before the fee and \+6\d\.\d\d% after it/.test(note),'fee note gives the share of value and the return before and after: '+note.trim());
// chunk 7: complete months only, Morningstar geometric capture
vm.runInContext('this.Y={monthlyFull,captureGeo}',ctx);
{const d=['2026-01-15','2026-01-30','2026-02-27','2026-03-31','2026-04-30','2026-05-29','2026-06-30','2026-07-15'];
 const m=ctx.Y.monthlyFull([0.5,0.1,-0.1,0.2,-0.05,0.3,0.9],d);
 ok(JSON.stringify(Object.keys(m))==='["2026-02","2026-03","2026-04","2026-05","2026-06"]','partial first month (from Jan 15) and partial last month (to Jul 15) are left out');
 const c=ctx.Y.captureGeo({a:0.2,b:0.1,c:0.3,d:-0.1,e:-0.2,f:-0.3},{a:0.1,b:0.05,c:0.15,d:-0.05,e:-0.1,f:-0.15});
 ok(Math.abs(c.upCap-((1.2*1.1*1.3)**(1/3)-1)/((1.1*1.05*1.15)**(1/3)-1))<1e-12 && Math.abs(c.dnCap-((0.9*0.8*0.7)**(1/3)-1)/((0.95*0.9*0.85)**(1/3)-1))<1e-12,'capture = geometric mean over up / down months, fund over benchmark');}
// chunk 5: industrial measures are n/m for banks, insurers and brokers only
{const rs=fs.readFileSync(__dirname+'/../src/research.js','utf8'), line=rs.split('\n').find(l=>l.startsWith('const isFinCo'));vm.runInContext(line+';this.isFinCo=isFinCo',ctx);
 const f=i=>ctx.isFinCo({industry:i});
 ok(f('Banks - Diversified')&&f('Insurance - Property & Casualty')&&f('Financial - Capital Markets')&&!f('Financial - Credit Services')&&!f('Asset Management')&&!f('Consumer Electronics'),'banks, insurers, brokers are n/m; card networks, asset managers and industrials are not');}
