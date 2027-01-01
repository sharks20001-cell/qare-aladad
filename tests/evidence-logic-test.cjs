/* Pure logic test. Real Android camera, permissions and IndexedDB integration
   still require an Android device. */
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../www/index.html'),'utf8');
const evidence=fs.readFileSync(path.join(__dirname,'../www/evidence-v2.js'),'utf8');
const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const main=scripts.find(s=>s.includes("const DBKEY="));
assert.ok(main);assert.ok(!/type="file"[^>]*accept="image\//.test(html));assert.ok(!/اختيار صورة/.test(html));
for(const script of scripts)new vm.Script(script);
const makeStorage=()=>{const a=new Map();return {getItem:k=>a.get(k)??null,setItem:(k,v)=>a.set(k,String(v)),removeItem:k=>a.delete(k)}};
const el=()=>({value:'',textContent:'',disabled:false,classList:{add(){},remove(){},toggle(){}},addEventListener(){},querySelector(){return null},querySelectorAll(){return []}});
const els=new Map();
const sandbox={console,crypto:crypto.webcrypto,Blob,URL,atob,Date,setTimeout,clearTimeout,setInterval,localStorage:makeStorage(),sessionStorage:makeStorage(),document:{querySelector:()=>null,querySelectorAll:()=>[],getElementById:id=>{if(!els.has(id))els.set(id,el());return els.get(id)}},window:{},confirm:()=>true,prompt:()=>'',alert:()=>{}};
const ctx=vm.createContext(sandbox);
vm.runInContext(main,ctx);vm.runInContext(evidence,ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../www/zones-v21.js'),'utf8'),ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../www/access-v22.js'),'utf8'),ctx);
vm.runInContext(`
 const fakePhotos=new Map();
 scheduleStateFlush=()=>{};
 dataStorage.setItem(ACCESS_PROFILE,JSON.stringify({branchCode:'TANTA',readerCode:'R001',readerName:'Test'}));dataStorage.setItem(ACCESS_DEVICE,'test-device');dataStorage.setItem(ACCESS_CYCLES,JSON.stringify({'initial-v2':'2027-01','other':'2027-02'}));
 scheduleStateFlush=()=>{};
 flushData=async()=>{};
 storeEvidence=async record=>fakePhotos.set(record.id,record);
 readEvidence=async id=>fakePhotos.get(id)||null;
 thumbnailFor=async blob=>blob;
 renderEvidencePreviews=()=>{};
 renderRows=()=>{};renderTransactions=()=>{};stats=()=>{};openDetail=i=>{current=i};
 sessionStorage.setItem(SESSION_KEY,JSON.stringify({username:'test',role:'admin'}));
 customers=[{id:1,serial:'10',name:'A',facility:'a',route:'001',region:'Test',last:'10',reading:'15',saved:false},{id:2,serial:'20',name:'B',facility:'b',route:'001',region:'Test',last:'20',reading:'',saved:false}];
 let options;
 dataStorage.setItem(ZONE_KEY,JSON.stringify({regions:[{region:'Test',revision:'test-revision',polygons:[[[[30.99,29.99],[31.01,29.99],[31.01,30.01],[30.99,30.01],[30.99,29.99]]]]}],history:[]}));
 window.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',Plugins:{Camera:{getPhoto:async o=>{options=o;return {dataUrl:'data:image/jpeg;base64,AAEC'}}},Geolocation:{getCurrentPosition:async()=>({coords:{latitude:30,longitude:31,accuracy:8},timestamp:Date.now()})}}};
`,ctx);
const evalAsync=code=>vm.runInContext('(async()=>{'+code+'})()',ctx);
(async()=>{
 assert.equal(await evalAsync('return finishCustomer(customers[0])'),false,'no evidence');
 assert.equal(await evalAsync('await quickSave(0);return customers[0].saved'),false,'quick save no bypass');
 for(const status of ['سليم','مظلم','متعذر','مغلق','مرفوع بالشركة']){
  const code=`const c=customers[0];current=0;c.saved=false;c.reading=${JSON.stringify(status==='سليم'?'15':'')};c.original='';c.capture=null;c.meterStatus=${JSON.stringify(status)};if(await finishCustomer(c))throw Error('no evidence');if(!await captureEvidence('meter'))throw Error('capture failed');if(options.source!=='CAMERA')throw Error('source');if(c.capture.location.status!=='inside'||c.capture.location.detectedRegion!=='Test'||'latitude' in c.capture.location||'longitude' in c.capture.location)throw Error('area metadata');return finishCustomer(c)`;
  assert.equal(await evalAsync(code),true,status);
 }
 assert.equal(await evalAsync("current=1;customers[1].meterStatus='مغلق';await captureEvidence('meter');customers[1].meterStatus='متعذر';return finishCustomer(customers[1])"),false,'changed status');
 assert.equal(await evalAsync("customers[1].meterStatus='مغلق';cycleId='other';return finishCustomer(customers[1])"),false,'old cycle');
 assert.equal(await evalAsync("cycleId='initial-v2';customers[1].original='';customers[1].capture=null;window.Capacitor.Plugins.Camera.getPhoto=async()=>{throw Error('cancel')};return captureEvidence('meter')"),false,'cancelled camera');
 assert.equal(await evalAsync("window.Capacitor=undefined;return captureEvidence('meter')"),false,'browser cannot upload image');
 const ret=await evalAsync("const c=customers[0],old=c.original;globalThis.prompt=q=>q.includes('Administrator')?'01105':'تصحيح';await returnCustomer(c.id);return JSON.stringify({saved:c.saved,cleared:!c.original,exists:!!(await readEvidence(old)),action:getTransactionLog().at(-1).action,reason:getTransactionLog().at(-1).reason})");
 assert.deepEqual(JSON.parse(ret),{saved:false,cleared:true,exists:true,action:'returned',reason:'تصحيح'});
 console.log('PASS: all five states, quick-save gate, explicit camera, no gallery, changed status, old cycle, cancel, returned audit + retained original.');
})().catch(e=>{console.error(e);process.exit(1)});
