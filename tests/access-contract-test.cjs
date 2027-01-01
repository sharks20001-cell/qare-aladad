'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto'),JSZip=require('jszip');
let XLSX,realWorkbook=true;
try{XLSX=require('xlsx')}catch(e){
 if(process.env.REQUIRE_REAL_XLSX==='1')throw e;
 realWorkbook=false;
 // This fallback checks the data passed to the worksheet API, NOT XLSX serialization.
 XLSX={utils:{aoa_to_sheet:rows=>({rows,'!ref':'A1:AZ'+rows.length}),encode_cell:({r,c})=>r+':'+c,book_new:()=>({sheets:{}}),book_append_sheet:(w,s,n)=>w.sheets[n]=s},write:w=>Buffer.from(JSON.stringify(w))};
}
const map=new Map(),saved=new Map();
const ctx=vm.createContext({console,Date,Intl,Blob,Uint8Array,ArrayBuffer,crypto:crypto.webcrypto,JSZip,XLSX,btoa,window:{JSZip,XLSX},dataStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)},evidenceId:()=>crypto.randomUUID(),evidenceExtension:()=> 'jpg',shortRoute:s=>s.slice(-3),readEvidence:async id=>saved.get(id)||null,ZONE_LABELS:{legacy:'قديم',inside:'داخل النطاق'},publicZoneResult:(l,region)=>({status:l?.status||'legacy',assignedRegion:region,detectedRegion:'',accuracy:null,zoneRevision:'',reason:''})});
const run=s=>vm.runInContext(s,ctx);
const result=s=>JSON.parse(run('JSON.stringify('+s+')'));
run(fs.readFileSync(path.join(__dirname,'../www/access-v22.js'),'utf8'));
run(`
 const p={branchCode:'TANTA',readerCode:'R001',readerName:'أحمد'};
 const device='device-1',cc='2027-01',sub='00012345678901234567',route='0000000000000123';
 const c={id:10,serial:'0010',route,facility:sub,name:'عميل / تجريبي',region:'منطقة أ',last:'10',reading:'20',phone:'01001234567',saved:true,original:'photo2',transactionAt:'2027-01-01T12:00:00Z'};
 const a={cycleId:'cycle-1',name:'test',customers:[c],transactions:[
  {customerId:10,name:c.name,facility:sub,serial:'0010',route,region:c.region,eventId:'e1',action:'completed',at:'2027-01-01T10:00:00Z',actor:'user',reading:'15',previousReading:'10',photoId:'photo1',status:'سليم'},
  {customerId:10,name:c.name,facility:sub,serial:'0010',route,region:c.region,eventId:'e2',action:'returned',at:'2027-01-01T11:00:00Z',actor:'admin',oldReading:'15',oldPhotoId:'photo1',reason:'تصحيح',reading:'15',status:'سليم'},
  {customerId:10,name:c.name,facility:sub,serial:'0010',route,region:c.region,eventId:'e3',action:'completed',at:'2027-01-01T12:00:00Z',actor:'user',oldReading:'15',oldPhotoId:'photo1',newReading:'20',newPhotoId:'photo2',previousReading:'10',status:'سليم',violationPhotoId:'missing',violationDescription:'test'}
 ]};
`);
const bytes=Buffer.from([255,216,255,217]);for(const id of ['photo1','photo2'])saved.set(id,{id,blob:new Blob([bytes],{type:'image/jpeg'}),name:'عميل / تجريبي',facility:'00012345678901234567',serial:'0010',route:'0000000000000123',region:'منطقة أ',kind:'meter',reader:'user',at:'2027-01-01T10:00:00Z',status:'سليم',source:'native-camera',location:{status:'inside'}});
(async()=>{
 assert.equal(run('accessCustomerKey("TANTA",sub)'),'TANTA|00012345678901234567');
 assert.equal(run('accessCustomerKey("TANTA","٠٠١٢")'),'TANTA|0012');
 assert.equal(run('accessReading("٠")'),'0');assert.throws(()=>run('accessReading("-1")'));
 assert.throws(()=>run('accessImportCell(12345678901234567890,"رقم الاشتراك")'),/رقماً طويلاً/);
 assert.throws(()=>run('accessValidateRoster([c],[c])'),/مكرر/);
 const csvRows=result('accessRowsFromTable(accessParseCSV("serial,route,subscription,name\\r\\n0010,000123,00012345678901234567,\\\"عميل, مثال\\\""))');
 assert.equal(csvRows[0].facility,'00012345678901234567');assert.equal(csvRows[0].name,'عميل, مثال');
 assert.equal(run('accessCairoDate("2027-01-01T22:30:00Z")'),'2027-01-02');
 const events=result('accessEvents(a,p,device,cc)');assert.deepEqual(events.map(e=>e.eventId),['e1','e2','e3']);
 assert.equal(events[2].consumption,10);assert.equal(events[1].oldReading,'15');
 assert.equal(run('accessEvents(a,p,device,cc)[0].eventId'),run('accessEvents(a,p,device,cc)[0].eventId'));
 const built=await run('accessBuildPart(a,accessEvents(a,p,device,cc),0,p,device,cc,1)');
 const zipped=await JSZip.loadAsync(await built.blob.arrayBuffer());const x=JSON.parse(await zipped.file('exchange.json').async('string'));
 assert.equal(x.package.missingPhotoCount,1);assert.equal(x.events.length,3);assert.equal(x.photos.length,3);
 assert.equal(x.customers[0].subscription,'00012345678901234567');assert.equal(x.events[2].oldPhotoPath,x.events[0].photoPath);
 for(const photo of x.photos){if(photo.availability==='missing'){assert.equal(photo.path,'');continue}
  assert.equal(photo.sha256,crypto.createHash('sha256').update(bytes).digest('hex'));assert.deepEqual(await zipped.file(photo.path).async('nodebuffer'),bytes);
  assert.match(photo.path,/م_0010__مسار_0000000000000123__اشتراك_00012345678901234567/);
 }
 const names=Object.keys(zipped.files);assert.ok(!names.some(n=>/password|credentials|المستخدمين/.test(n)));
 assert.ok(zipped.file('staging/Events.csv'));assert.ok(zipped.file('access.xlsx'));
 if(realWorkbook){const wb=XLSX.read(await zipped.file('access.xlsx').async('nodebuffer'),{type:'buffer'});const customers=XLSX.utils.sheet_to_json(wb.Sheets.Customers,{raw:true});assert.equal(customers[0].subscription,'00012345678901234567');assert.ok(wb.Sheets['مراجعة عربية']);}
 const built2=await run('accessBuildPart(a,Array.from({length:101},(_,i)=>({...accessEvents(a,p,device,cc)[0],eventId:"bulk"+i,photoId:"",oldPhotoId:"",violationPhotoId:""})),0,p,device,cc,1)');
 assert.equal(built2.next,100);assert.equal(built2.meta.completeExport,false);
 ctx.testReceipt={schemaVersion:1,branchCode:'TANTA',readerCode:'R001',deviceId:'device-1',cycleCode:'2027-01',packageId:'p1',events:[{eventId:'e1',status:'accepted'},{eventId:'e2',status:'review'}]};
 ctx.testHandoffs={p1:{branchCode:'TANTA',readerCode:'R001',deviceId:'device-1',cycleCode:'2027-01',eventIds:['e1','e2']}};
 assert.deepEqual(result('accessValidateReceipt(testReceipt,testHandoffs,device).map(e=>e.eventId)'),['e1']);
 assert.throws(()=>run('accessValidateReceipt({...testReceipt,deviceId:"wrong"},testHandoffs,device)'));
 assert.throws(()=>run('accessValidateReceipt({...testReceipt,events:[{eventId:"unknown",status:"accepted"}]},testHandoffs,device)'));
 // Check chunked native handoff behavior using a bridge test double.
 let chunks=[],shareCall=null;
 ctx.nativePlugins=()=>({Filesystem:{writeFile:async x=>{chunks=[Buffer.from(x.data,'base64')]},appendFile:async x=>{chunks.push(Buffer.from(x.data,'base64'))},getUri:async()=>({uri:'file:///cache/Access_test.zip'})},Share:{share:async x=>{shareCall=x;return {}}}});
 ctx.testBlob=new Blob([Buffer.alloc(420000,7)]);
 assert.equal(await run('accessShare(testBlob,"Access_test.zip")'),'shared');
 assert.equal(Buffer.concat(chunks).length,420000);assert.equal(Buffer.concat(chunks)[419999],7);assert.deepEqual(Array.from(shareCall.files),['file:///cache/Access_test.zip']);
 // Verify only a completely copied file is exposed under the USB filename.
 const outbox=new Map(),copies=[];
 const fsUSB={
  writeFile:async x=>outbox.set(x.directory+':'+x.path,Buffer.from(x.data,'base64')),
  appendFile:async x=>outbox.set(x.directory+':'+x.path,Buffer.concat([outbox.get(x.directory+':'+x.path),Buffer.from(x.data,'base64')])),
  mkdir:async()=>{},
  copy:async x=>{copies.push(x.to);outbox.set(x.toDirectory+':'+x.to,outbox.get(x.directory+':'+x.from))},
  stat:async x=>({size:outbox.get(x.directory+':'+x.path)?.length||0}),
  rename:async x=>{outbox.set(x.toDirectory+':'+x.to,outbox.get(x.directory+':'+x.from));outbox.delete(x.directory+':'+x.from)},
  deleteFile:async x=>outbox.delete(x.directory+':'+x.path),
  getUri:async()=>({uri:'file:///cache/test.zip'})
 };
 ctx.nativePlugins=()=>({Filesystem:fsUSB,Share:{share:async()=>{throw Error('should not share if USB succeeded')}}});
 assert.equal(await run('accessShare(testBlob,"Access_usb.zip")'),'usb');
 assert.deepEqual(copies,['QareAladad/Outbox/Access_usb.zip.partial']);
 assert.equal(outbox.get('DOCUMENTS:QareAladad/Outbox/Access_usb.zip').length,420000);
 assert.equal(outbox.has('DOCUMENTS:QareAladad/Outbox/Access_usb.zip.partial'),false);
 let fallback=false;fsUSB.copy=async()=>{throw Error('Documents denied')};
 ctx.nativePlugins=()=>({Filesystem:fsUSB,Share:{share:async()=>{fallback=true}}});
 assert.equal(await run('accessShare(testBlob,"Access_fallback.zip")'),'shared');assert.equal(fallback,true);
 // Store a synthetic ZIP for the separate Python preflight when requested.
 if(process.env.TEST_BUNDLE_OUT)fs.writeFileSync(process.env.TEST_BUNDLE_OUT,Buffer.from(await built.blob.arrayBuffer()));
 console.log('PASS: stable keys, exact long identifiers, CSV quoted values, duplicate rejection, correction records, original hash/bytes, missing-image marker, retry-safe IDs, batch limit.'+(realWorkbook?' Real XLSX serialized and read.':' XLSX API mocked locally; CI runs real XLSX.'));
})().catch(e=>{console.error(e);process.exit(1)});
