'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'www/index.html'),'utf8'),pkg=require('../package.json'),cap=require('../capacitor.config.json');
for(const [i,m] of [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].entries())new vm.Script(m[1],{filename:'inline-'+i});
for(const f of fs.readdirSync(path.join(root,'www')).filter(f=>f.endsWith('.js')))new vm.Script(fs.readFileSync(path.join(root,'www',f),'utf8'),{filename:f});
// Inline event handlers are code as well; parse without executing.
for(const [i,m] of [...html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').matchAll(/\son[a-z]+="([^"]*)"/gi)].entries()){
 const source=m[1].replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
 new vm.Script('(function(event){'+source+'})',{filename:'handler-'+i});
}
assert.equal(cap.appId,'com.sharks20001cell.qarealadad.v2');
assert.equal(cap.webDir,'www');
assert.equal(pkg.version,'2.3.1');
for(const id of ['authUser','authPass','authPass2','authSubmit','customerPhone','totalFloors','activeFloors','customerRows','accessReceiptFile','accessRestoreFile','accessExportDialog']){
 assert.equal([...html.matchAll(new RegExp('id="'+id+'"','g'))].length,1,id);
}
const section=html.slice(html.indexOf('<section class="screen" id="customers">'),html.indexOf('</section>',html.indexOf('<section class="screen" id="customers">')));
assert.equal([...section.matchAll(/<col\s+class="col-/g)].length,9);
for(const [column,width] of Object.entries({selection:32,serial:48,route:48,facility:86,name:134,reading:82,camera:50}))assert.ok(html.includes('#customers .col-'+column+'{width:'+width+'px}'),column);
assert.ok(html.includes('#customers .tablewrap{width:100%;max-width:100%;overflow:auto'));
assert.ok(html.includes('#customers table{width:100%;min-width:586px;table-layout:fixed'));
assert.ok(html.includes('customerVisibleCount=20'));
assert.ok(html.includes('window.qareReady=true'));
assert.ok(html.includes('id="authSubmit" type="submit" disabled'));
assert.ok(!/type="file"[^>]*accept="image\//.test(html),'no photo picker');
assert.ok(html.includes("f.type==='application/pdf'||/\\.pdf$/i.test(f.name)"),'PDF filename fallback');
const wf=fs.readFileSync(path.join(root,'.github/workflows/build-apk.yml'),'utf8');
assert.ok(wf.includes('versionCode 7')&&wf.includes('versionName "2.3.1"')&&wf.includes('npm run test:browser'));
console.log('PASS: script syntax, app identity, required fields, frozen customer layout rules, PDF recognition, startup guard, build metadata.');
