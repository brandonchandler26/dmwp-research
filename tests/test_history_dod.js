// Verification chunk 11 (Dec 20, 2026): date-of-death helpers. node tests/test_history_dod.js
const fs=require('fs'),vm=require('vm');
const ctx={console,Math,Date,Intl,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{},location:{hash:''},navigator:{},fetch:()=>Promise.reject('no')};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../src/core.js','utf8')+';this.X={irsValue,exDividendsNear,avdDate,officialValue,strayPrints,fundAccrual,cents}',ctx);
const hs=fs.readFileSync(__dirname+'/../src/history.js','utf8'), fx=hs.slice(hs.indexOf('function fixedOn'), hs.indexOf('}\n', hs.indexOf('return null;', hs.indexOf('function fixedOn')))+2);
vm.runInContext(fx+';this.fixedOn=fixedOn',ctx);
const X=ctx.X, ok=(c,m)=>{if(!c){console.log('FAIL',m);process.exitCode=1}else console.log('PASS',m)};
const C=['2026-06-08','2026-06-09','2026-06-10','2026-06-11','2026-06-12','2026-06-15','2026-06-16'];
const s={d:C,h:[null,11,null,null,null,21,null],l:[null,9,null,null,null,19,null],c:[10,10,10,10,10,20,20],ac:C.map(()=>1)};
let r=X.irsValue(s,{},C,'2026-06-11','mean'); ok(r.fmv===15,'Reg. 20.2031-2(b)(1): 2 trading days before, 2 after -> equal weights (15)');
r=X.irsValue(s,{},C,'2026-06-12','mean'); ok(r.fmv===17.5 && /No sales of this security that day/.test(r.method),'3 before / 1 after -> 17.5, and says the security (not the market) had no sales');
r=X.irsValue({d:['2026-06-12','2026-06-15'],h:[11,21],l:[9,19],c:[10,20],ac:[1,1]},{},['2026-06-12','2026-06-15'],'2026-06-13','mean'); ok(r.fmv===15 && /^Not a trading day/.test(r.method),'Saturday: equal weights, "Not a trading day"');
const acts={splits:[['2026-06-10',2]],divs:[['2026-06-09',0.5,'2026-06-30','2026-06-09','',1.0]]};
ok(X.exDividendsNear(acts,'2026-06-11')[0].amt===0.5,'receivable per share held at death: $1.00 pre-split = $0.50 after a 2:1 split before death');
ok(X.exDividendsNear(acts,'2026-06-09')[0].amt===1,'death on the ex-date, before the split: $1.00 per share held');
ok(X.avdDate('2025-08-31')==='2026-02-28','alternate valuation date: Aug 31 -> Feb 28');
const log={IWR:['2001-07-23 to 2001-07-27: close -27.6% excursion that reverted (zero volume); replaced by the line between 2001-07-20 and 2001-07-30','2026-11-18: moved 7.57% adjustment to 2026-12-15'],OLD:['2008-10-13: c -1.3% excursion that reverted; replaced by the line']};
ok(!!ctx.fixedOn(log,'IWR','2001-07-25') && !ctx.fixedOn(log,'IWR','2001-07-30') && !ctx.fixedOn(log,'IWR','2026-11-18'),'corrected close days are flagged; adjacent real bars and adjusted-only moves are not');
ok(!!ctx.fixedOn(log,'OLD','2008-10-13'),'older log wording ("c … excursion") is read too');
// chunk 9: a typed smoothing ρ ≥ 1 is held at 0.9 instead of dividing by zero
vm.runInContext('this.CS=customSeriesFrom',ctx);
{const days=[];for(let t=Date.parse('2020-01-01');t<=Date.parse('2022-12-31');t+=864e5){const d=new Date(t);if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));}
 const pts=[['2020-01-01',100],['2020-12-31',110],['2021-12-31',99],['2022-12-30',120]];
 const a=ctx.CS({pts,desmooth:true,rho:1},days), b=ctx.CS({pts,desmooth:true,rho:0.9},days);
 ok(isFinite(a.c[a.c.length-1]) && a.c[a.c.length-1]===b.c[b.c.length-1] && a.rho===0.9,'custom asset: typed ρ = 1 is held at 0.9 (series stays finite)');}

// Dec 29, 2026: official figures, stray prints, month-end accrual, cents
{const v=X.irsValue({d:['2026-12-18'],h:[156.97],l:[148.48],c:[154],ac:[1]},{},['2026-12-18'],'2026-12-18','mean');
 const o=X.officialValue(v,{h:155.17,l:148.485}); ok(Math.abs(o.fmv-151.8275)<1e-9 && o.official && X.cents(o.fmv*10)===1518.28,'official high/low: mean 151.8275, 10 sh = $1,518.28');
 ok(Math.abs(X.officialValue(v,{h:155.17}).fmv-(155.17+148.48)/2)<1e-9,'only the high typed: our low is kept');
 ok(X.officialValue(v,{acc:5})===v && X.officialValue(v,null)===v,'an accrual alone leaves the price alone');
 ok(X.officialValue(v,{h:100}).fmv===v.fmv && /ignored/.test(X.officialValue(v,{h:100}).warn),'a high below the low is ignored with a warning');
 ok(X.cents(3*.335)===1.01 && X.cents(1.005)===1.01,'half a cent rounds up, as on the official report');}
{const t0=Date.parse('2026-12-18T14:30:00Z')/1000, mk=(f)=>{const m={ts:[],h:[],l:[]};for(let i=0;i<390;i++){m.ts.push(t0+i*60);const [h,l]=f(i);m.h.push(h);m.l.push(l);}return m;};
 const base=i=>[150+i*.013+.1,150+i*.013-.1];
 let S=X.strayPrints(mk(i=>i===389?[156.97,153.8]:base(i)),'2026-12-18',156.97,149.9); ok(S.length===1&&S[0].side==='high'&&S[0].min===959&&Math.abs(S[0].next-155.144)<1e-6,'last-minute spike is flagged with the next-highest price');
 ok(X.strayPrints(mk(base),'2026-12-18',155.157,149.9).length===0,'an ordinary trending day is not flagged');
 ok(X.strayPrints(mk(base),'2026-12-18',160,149.9).length===0,'a high the minute bars never show is not called a stray print');
 ok(X.strayPrints({ts:[],h:[],l:[]},'2026-12-18',1,1).length===0,'no minute bars, no flag');}
{const D=[['2026-08-31',.033],['2026-09-30',.035],['2026-10-30',.038],['2026-11-30',.034]];
 let a=X.fundAccrual({divs:D},'2026-12-18'); ok(a&&a.days===18&&!a.known&&Math.abs(a.amt-.034/30*18)<1e-12,'month-end payer: 18 days at the November daily rate');
 a=X.fundAccrual({divs:[...D,['2026-12-31',.0372]]},'2026-12-18'); ok(a.known&&Math.abs(a.amt-.0372/31*18)<1e-12,'uses the actual December payout once it is on file');
 ok(X.fundAccrual({divs:[['2026-09-15',.2],['2026-12-15',.2]]},'2026-12-18')===null,'a quarterly payer has no accrual estimate');}
