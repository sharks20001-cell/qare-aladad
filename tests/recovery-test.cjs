'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto'),JSZip=require('jszip');
const root=path.join(__dirname,'..');
function makeSnapshot(n=3500,completed=1200){
 const branchCode='1',readerCode='1000',readerName='إسلام',cycleCode='2027-01',localCycleId='cycle-old',acceptedThrough='2027-01-01T12:00:00Z';
 const customers=Array.from({length:n},(_,i)=>({customerKey:'1|'+String(i+1).padStart(20,'0'),subscription:String(i+1).padStart(20,'0'),serial:String((i+1)*10),route:'0000123',region:'منطقة تجريبية',customerName:'مشترك تجريبي '+(i+1),phone:'01000000000',totalFloors:4,activeFloors:2,previousReading:'100',branchCode,readerCode,cycleCode,localCycleId,deviceId:'old-device'}));
 const events=customers.slice(0,completed).map((c,i)=>({eventId:'event-'+(i+1),deviceId:'old-device',localCycleId,sequence:i+1,branchCode,readerCode,readerName,cycleCode,customerKey:c.customerKey,subscription:c.subscription,serial:c.serial,route:c.route,region:c.region,customerName:c.customerName,action:'completed',eventAt:acceptedThrough,actor:'old-login',reason:'',previousReading:'100',reading:'150',oldReading:'',oldStatus:'',status:'سليم',phone:c.phone,totalFloors:4,activeFloors:2,photoId:'photo-'+(i+1),oldPhotoId:'',violationPhotoId:'',violationDescription:'',violationSavedAt:'',legacy:false,sourceCompleteness:'recorded',consumption:50,readingReview:''}));
 const hash=crypto.createHash('sha256').update(Buffer.from([255,216,255,217])).digest('hex');
 const photos=events.map(e=>({photoId:e.photoId,customerKey:e.customerKey,subscription:e.subscription,serial:e.serial,route:e.route,region:e.region,customerName:e.customerName,kind:'meter',capturedAt:acceptedThrough,capturedBy:e.actor,captureStatus:'سليم',source:'native-camera',zoneStatus:'inside',assignedRegion:e.region,detectedRegion:e.region,accuracy:10,zoneRevision:'z1',zoneReason:'',path:'',sha256:hash,byteSize:4,mime:'image/jpeg',availability:'archived'}));
 return {format:'qare-access-recovery',schemaVersion:1,testOnly:true,restoreId:'recovery-test-1',branchCode,readerCode,readerName,cycleCode,localCycleId,cycleName:'دورة يناير (اختبار)',acceptedThrough,customerCount:n,eventCount:events.length,photoCount:photos.length,completedCount:completed,customers,events,photos};
}
exports.makeSnapshot=makeSnapshot;
if(require.main===module)(async()=>{
const state=new Map();
const XLSX={utils:{aoa_to_sheet:rows=>({rows,'!ref':'A1:AZ'+rows.length}),encode_cell:({r,c})=>r+':'+c,book_new:()=>({sheets:{}}),book_append_sheet:(w,s,n)=>w.sheets[n]=s},write:w=>Buffer.from(JSON.stringify(w))};
const ctx=vm.createContext({console,Date,Intl,Blob,Uint8Array,crypto:crypto.webcrypto,JSZip,XLSX,window:{JSZip,XLSX},dataStorage:{getItem:k=>state.get(k)??null,setItem:(k,v)=>state.set(k,v)},evidenceId:()=>crypto.randomUUID(),evidenceExtension:()=> 'jpg',shortRoute:s=>s.slice(-3),identityOf:c=>[c.region,c.route,c.facility,c.serial].join('|'),noReadingAllowed:s=>['مظلم','متعذر','مرفوع بالشركة'].includes(s),readEvidence:async()=>null,ZONE_LABELS:{inside:'داخل'},publicZoneResult:(l,region)=>({status:l?.status||'legacy',assignedRegion:region,detectedRegion:'',accuracy:null,zoneRevision:'',reason:''})});
const run=s=>vm.runInContext(s,ctx);
for(const f of ['access-v22.js','recovery-v23.js'])run(fs.readFileSync(path.join(root,'www',f),'utf8'));
ctx.raw=makeSnapshot();ctx.profile={branchCode:'1',readerCode:'1000',readerName:'إسلام'};
run('const p=recoveryValidate(raw,profile,"2027-01");');
assert.equal(run('p.done'),1200);assert.equal(run('p.customers.filter(c=>!c.saved).length'),2300);
assert.equal(run('p.customers[0].last'),'100');assert.equal(run('p.customers[0].reading'),'150');
assert.equal(run('p.customers[0].facility'),'00000000000000000001');assert.equal(run('p.customers[0].phone'),'01000000000');
assert.equal(run('p.customers[0].capture.restored'),true);assert.equal(run('p.customers[0].capture.location.status'),'inside');
assert.throws(()=>run('recoveryValidate(raw,{...profile,readerCode:"1010"},"")'));
assert.throws(()=>run('recoveryValidate(raw,profile,"2027-02")'));
assert.throws(()=>run('recoveryValidate({...raw,customers:[raw.customers[0],raw.customers[0]],customerCount:2},profile,"")'));
assert.throws(()=>run('recoveryValidate({...raw,completedCount:1199},profile,"")'));
assert.equal(run('Object.keys(p.receipts).length'),1200);
run('dataStorage.setItem(ACCESS_RECOVERED_PHOTOS,JSON.stringify(p.photos));const a={cycleId:raw.localCycleId,customers:p.customers,transactions:p.transactions};const old=accessEvents(a,profile,"new-device",raw.cycleCode);');
assert.equal(run('old.length'),1200);assert.equal(run('old[0].eventId'),'event-1');assert.equal(run('old[0].deviceId'),'old-device');assert.equal(run('old[1199].sequence'),1200);
assert.equal(run('old.filter(e=>!p.receipts[e.eventId]).length'),0);
const result=await run('accessBuildPart(a,old,0,profile,"new-device",raw.cycleCode,1)');
const archive=await JSZip.loadAsync(await result.blob.arrayBuffer()),exchange=JSON.parse(await archive.file('exchange.json').async('string'));
assert.equal(exchange.package.deviceId,'new-device');assert.equal(exchange.events[0].deviceId,'old-device');assert.equal(exchange.events[0].restored,true);
assert.equal(exchange.photos[0].availability,'archived');assert.equal(exchange.package.missingPhotoCount,0);
run('const c=p.customers[1200];c.saved=true;c.reading="160";c.original="new-photo";a.transactions.push({eventId:"new-event",facility:c.facility,name:c.name,route:c.route,region:c.region,serial:c.serial,action:"completed",reading:"160",status:"سليم",photoId:c.original});const next=accessEvents(a,profile,"new-device",raw.cycleCode);');
assert.equal(run('next.length'),1201);assert.equal(run('next.at(-1).deviceId'),'new-device');assert.equal(run('next.filter(e=>!p.receipts[e.eventId]).length'),1);
ctx.small=makeSnapshot(2,1);
ctx.small.photos[0].path='photos/photo-1.jpg';ctx.small.photos[0].availability='present';
const zip=new JSZip();zip.file('restore.json',JSON.stringify(ctx.small));zip.file('photos/photo-1.jpg',Buffer.from([255,216,255,217]));
const bytes=await zip.generateAsync({type:'uint8array'});ctx.file={name:'test.zip',size:bytes.length,arrayBuffer:async()=>bytes.buffer};
const withPhoto=await run('recoveryRead(file,profile,"")');assert.equal(withPhoto.records.length,1);assert.equal(withPhoto.records[0].restored,true);
zip.file('photos/photo-1.jpg',Buffer.from([255,216,254,217]));const bad=await zip.generateAsync({type:'uint8array'});ctx.badFile={name:'test.zip',size:bad.length,arrayBuffer:async()=>bad.buffer};
await assert.rejects(run('recoveryRead(badFile,profile,"")'),/بصمة/);
ctx.corrected=makeSnapshot(3,1);
const first=ctx.corrected.events[0];ctx.corrected.events.push({...first,eventId:'return-1',sequence:2,action:'returned',oldReading:'150',oldPhotoId:first.photoId,reason:'تصحيح'},{...first,eventId:'correction-1',sequence:3,reading:'160',oldReading:'150',oldPhotoId:first.photoId,reason:'تصحيح'});
ctx.corrected.eventCount=3;
assert.equal(run('recoveryValidate(corrected,profile,"").customers[0].reading'),'160');
assert.equal(run('recoveryValidate(corrected,profile,"").transactions.length'),3);
// Verify commit orchestration with simulated transaction callbacks; live
// IndexedDB is separately covered by recovery-browser-test.cjs.
ctx.setTimeout=setTimeout;
run(`
 let customers=[],currentCycle='الدورة الحالية',cycleId='initial-v2',current=0,customerVisibleCount=20,selectedRegionFilter='all',selectedRouteFilter='all';
 const DBKEY='customers',TXKEY='transactions',EVIDENCE_STORE='captures',stateCache=new Map(),dirtyState=new Set(),selectedCustomerIds=new Set();
 function getTransactionLog(){return []}function getCycleArchives(){return []}
 async function flushData(){}async function evidenceIds(){return []}
 let forceAbort=true,committed=new Map();
 async function openEvidenceDB(){return {close(){},transaction(){const pending=new Map(),t={objectStore(){return {put(v,k){pending.set(k,v)},add(){}}},abort(){this.onabort?.()}};setTimeout(()=>{if(forceAbort)t.onabort();else{for(const [k,v] of pending)committed.set(k,v);t.oncomplete()}},0);return t}}}
 const commitPlan=recoveryValidate(raw,profile,"");
 `);
await assert.rejects(run('recoveryCommit(commitPlan)'),/ألغيت/);
assert.equal(run('customers.length'),0);assert.equal(run('stateCache.size'),0);
run('forceAbort=false;');
await run('recoveryCommit(commitPlan)');
assert.equal(run('customers.length'),3500);assert.equal(run('JSON.parse(committed.get(DBKEY)).filter(c=>c.saved).length'),1200);
assert.equal(run('recoveryEmptyPhone()'),false);
await assert.rejects(run('recoveryCommit(commitPlan)'),/الهاتف يحتوي بيانات/);
if(process.env.RECOVERY_EXAMPLE)fs.writeFileSync(process.env.RECOVERY_EXAMPLE,JSON.stringify(makeSnapshot(),null,0));
console.log('PASS: 3500/1200/2300, old device/event IDs, no duplicates, new event, exact subscription, archived GPS verdict, wrong reader/cycle rejection, correction audit, optional photo SHA-256.');
})().catch(e=>{console.error(e);process.exit(1)});
