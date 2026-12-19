// Every source file must parse: one syntax error blanks the whole app (Dec 19, 2026: an apostrophe in fundpage.js).
// Also checks the built index.html's scripts. node tests/test_syntax.js
const fs=require('fs'),vm=require('vm'),path=require('path');let bad=0;
const chk=(name,code)=>{try{new vm.Script(code,{filename:name});}catch(e){bad++;console.log('FAIL',name,e.message);}};
const dir=path.join(__dirname,'..','src');for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.js')))chk(f,fs.readFileSync(path.join(dir,f),'utf8'));
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');let i=0;
for(const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)){if(!/type="(application\/json|text\/template)"/.test(m[0]))chk('index.html script '+(++i),m[1]);}
if(bad)process.exitCode=1;else console.log('PASS all',fs.readdirSync(dir).filter(f=>f.endsWith('.js')).length,'source files and',i,'index.html scripts parse');
