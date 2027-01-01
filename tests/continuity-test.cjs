const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=require('node:path').join(__dirname,'../www');
const html=fs.readFileSync(root+'/index.html','utf8');
const main=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const DBKEY='));
const store=()=>{const a=new Map();return {getItem:k=>a.get(k)??null,setItem:(k,v)=>a.set(k,String(v)),removeItem:k=>a.delete(k)}};
const els=new Map(),el=()=>({value:'',textContent:'',classList:{add(){},remove(){},toggle(){},contains(){return false}},addEventListener(){},querySelector(){return null},querySelectorAll(){return []}});
let input,submit,closeHandler;
const doc={querySelector:()=>null,querySelectorAll:()=>[],getElementById:k=>{if(!els.has(k))els.set(k,el());return els.get(k)},body:{appendChild(){}},createElement(tag){
 if(tag!=='dialog')return el();
 input={value:'01105',focus(){}};submit={addEventListener:(name,cb)=>{submit.click=cb}};
 return {style:{},querySelector:id=>id==='#cyclePinInput'?input:id==='#cyclePinSubmit'?submit:el(),addEventListener:(name,cb)=>{if(name==='close')closeHandler=cb},showModal(){submit.click()},close(v){this.returnValue=v;closeHandler()},remove(){}}
}};
const sandbox={console:{...console,error:()=>{}},crypto:crypto.webcrypto,Date,Intl,Blob,URL,setTimeout,clearTimeout,setInterval,localStorage:store(),sessionStorage:store(),document:doc,window:{},confirm:()=>true,prompt:()=>'منطقة جديدة',alert:()=>{}};
const ctx=vm.createContext(sandbox);
for(const code of [main,...['evidence-v2.js','zones-v21.js','access-v22.js','recovery-v23.js'].map(f=>fs.readFileSync(root+'/'+f,'utf8'))])vm.runInContext(code,ctx);
vm.runInContext(`
 scheduleStateFlush=()=>{};flushData=async()=>{};
 renderRows=()=>{};renderTransactions=()=>{};stats=()=>{};refreshEvidenceControls=()=>{};accessResetPlan=()=>{};renderZoneAdmin=()=>{};
 customers=[{id:1,serial:'10',facility:'000001',route:'123',name:'أحمد',region:'منطقة أولى',last:'100',reading:'',saved:false}];
 saveCustomerPhone('01001234567');updateFloorData('total','4');updateFloorData('active','2');
 customers[0].reading='125';customers[0].saved=true;persist();
 `,ctx);
const run=s=>vm.runInContext(s,ctx);
(async()=>{
 await run('startNewCycle()');
 assert.equal(run('customers[0].phone'),'01001234567');assert.equal(run('customers[0].totalFloors'),4);assert.equal(run('customers[0].activeFloors'),2);assert.equal(run('customers[0].last'),'125');assert.equal(run('customers[0].saved'),false);
 await run('startNewCycle()');
 assert.equal(run('customers[0].phone'),'01001234567');assert.equal(run('customers[0].totalFloors'),4);assert.equal(run('customers[0].activeFloors'),2);
 ctx.file={name:'new.csv',type:'text/csv',text:async()=> 'serial,route,subscription,name\n20,456,000002,محمد'};
 await run('adminImportAuthorized=true;importData({files:[file],value:""})');
 assert.equal(run('customers.length'),2);assert.equal(run('customers[0].phone'),'01001234567');assert.equal(run('customers[0].totalFloors'),4);assert.equal(run('customers[0].activeFloors'),2);
 ctx.prompt=()=> 'منطقة ثالثة';ctx.file2={name:'dupe.csv',type:'text/csv',text:async()=> 'serial,route,subscription,name\n30,789,000001,أحمد'};
 await run('adminImportAuthorized=true;importData({files:[file2],value:""})');
 assert.equal(run('customers.length'),2);assert.equal(run('customers[0].phone'),'01001234567');
 assert.equal(run('matchesCustomerSearch(customers[0],"احمد")'),true);
 assert.equal(run('matchesCustomerSearch(customers[0],"000001")'),true);
 assert.equal(run('matchesCustomerSearch(customers[0],"10")'),true);
 assert.equal(run('matchesCustomerSearch(customers[0],"1")'),false);
 ctx.prompt=()=> 'منطقة PDF';ctx.pdf={name:'test.PDF',type:'application/octet-stream'};
 run('importInvoicePdf=async()=>[{serial:"30",route:"789",facility:"000003",name:"PDF customer"}];');
 await run('adminImportAuthorized=true;importData({files:[pdf],value:""})');
 assert.equal(run('customers.length'),3,'PDF recognition without MIME');
 assert.equal(run('customers[0].phone'),'01001234567');
 console.log('PASS: 2 successive cycles; new CSV append; duplicate subscription rejected; phone leading zero and floors preserved; prior reading carried forward.');
})().catch(e=>{console.error(e);process.exit(1)});
