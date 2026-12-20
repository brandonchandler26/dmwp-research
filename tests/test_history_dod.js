// Verification chunk 11 (Dec 20, 2026): date-of-death helpers. node tests/test_history_dod.js
const fs=require('fs'),vm=require('vm');
const ctx={console,Math,Date,Intl,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{},location:{hash:''},navigator:{},fetch:()=>Promise.reject('no')};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../src/core.js','utf8')+';this.X={irsValue,exDividendsNear,avdDate}',ctx);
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
