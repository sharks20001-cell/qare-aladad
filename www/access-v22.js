'use strict';
// Offline exchange contract v1. Access uses explicit stable text keys, never row numbers.
const ACCESS_PROFILE='qare_access_profile_v1', ACCESS_CYCLES='qare_access_cycle_codes_v1', ACCESS_DEVICE='qare_access_device_v1';
const ACCESS_MAX_BYTES=48*1024*1024, ACCESS_MAX_EVENTS=100;
let accessPlan=null;
const accessString=v=>String(v??'').trim();
function accessJSON(key,fallback){try{return JSON.parse(dataStorage.getItem(key)||'null')??fallback}catch(_){return fallback}}
function accessProfile(){return accessJSON(ACCESS_PROFILE,null)}
function accessCodes(){return accessJSON(ACCESS_CYCLES,{})}
function accessDevice(){return dataStorage.getItem(ACCESS_DEVICE)||''}
function accessCode(v){return accessString(v).toUpperCase()}
function validAccessCode(v){return /^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(v)}
function accessSubscription(v){return accessString(v).replace(/[٠-٩۰-۹]/g,ch=>String(ch.charCodeAt(0)-(ch>='۰'?1776:1632)))}
function accessCustomerKey(branch,subscription){return branch+'|'+accessSubscription(subscription)}
function accessCycleReady(){return !!(accessProfile()&&accessDevice()&&accessCodes()[cycleId])}
function accessRequireSetup(){if(accessCycleReady())return true;evidenceMessage('اطلب من المسؤول تثبيت كود القارئ وكود دورة العمل من Administrator أولاً.');alert('يلزم تعريف القارئ والدورة قبل تسجيل معاملات جديدة.');return false}
function accessEventFields(c){return {eventId:evidenceId(),serial:accessString(c.serial??c.id),previousReading:accessString(c.last),phone:accessString(c.phone),totalFloors:c.totalFloors??null,activeFloors:c.activeFloors??null,violationDescription:accessString(c.violationDescription),violationPhotoId:c.violationPhoto||'',violationSavedAt:c.violationSavedAt||'',savedBy:c.savedBy||'',transactionAt:c.transactionAt||'',schemaVersion:1}}
function accessCyclesList(){return [{cycleId,name:currentCycle,customers,transactions:getTransactionLog()},...getCycleArchives().map(a=>({...a,cycleId:a.cycleId||''}))].filter(a=>a.cycleId)}
function accessFindCycle(id){return accessCyclesList().find(a=>a.cycleId===id)}
function accessRenderSetup(){
 const p=accessProfile(),code=accessCodes()[cycleId]||'',el=document.getElementById('accessProfileStatus');if(!el)return;
 el.textContent=p?'القارئ: '+p.readerName+' • '+p.readerCode+' • الفرع: '+p.branchCode:'لم يتم تعريف هذا الهاتف لقارئ.';
 document.getElementById('accessCycleStatus').textContent=code?'كود الدورة الحالية: '+code:'الدورة الحالية بلا كود موحد.';
 const sel=document.getElementById('accessSetupCycle');const prev=sel.value;sel.replaceChildren();for(const a of accessCyclesList()){const o=document.createElement('option');o.value=a.cycleId;o.textContent=a.name+' — '+(accessCodes()[a.cycleId]||'لم يحدد الكود');sel.append(o)}if([...sel.options].some(o=>o.value===prev))sel.value=prev;
}
async function initializeAccessState(){
 if(!accessDevice())dataStorage.setItem(ACCESS_DEVICE,evidenceId());
 await flushData();
}
async function setupAccessProfile(){
 if(!zoneAdminActive()||captureBusy||operationBusy)return;
 if(accessProfile()){alert('هوية القارئ ثابتة لهذا التثبيت حتى لا تختلط البيانات. عند تغيير القارئ احتفظ بالحزم ثم جهز جهازًا منفصلًا.');return}
 if(!requireAdminPassword('تعريف القارئ'))return;
 const branch=prompt('كود الفرع الموحد (أرقام أو حروف إنجليزية):','1');if(branch===null)return;
 const code=prompt('كود القارئ الوظيفي الموحد (مثال 1000):');if(code===null)return;
 const name=prompt('اسم القارئ بالكامل:');if(name===null)return;
 const p={branchCode:accessCode(branch),readerCode:accessCode(code),readerName:accessString(name)};
 if(!validAccessCode(p.branchCode)||!validAccessCode(p.readerCode)||!p.readerName||p.readerName.length>100){alert('أدخل كودًا صحيحًا بالإنجليزية واسمًا واضحًا.');return}
 if(!confirm('تثبيت هوية '+p.readerName+' ('+p.readerCode+') لهذا الهاتف؟ يجب أن يكون الكود مطابقًا لسجل الإدارة.'))return;
 operationBusy=true;
 try{dataStorage.setItem(ACCESS_PROFILE,JSON.stringify(p));await flushData();accessRenderSetup()}catch(e){dataStorage.removeItem(ACCESS_PROFILE);alert('تعذر تثبيت الهوية. '+e.message)}finally{operationBusy=false}
}
async function setupAccessCycle(){
 if(!zoneAdminActive()||captureBusy||operationBusy)return;
 const id=document.getElementById('accessSetupCycle').value;
 if(!accessFindCycle(id)||!requireAdminPassword('تعريف دورة العمل'))return;
 const codes=accessCodes();if(codes[id]){alert('تم تثبيت الكود بالفعل: '+codes[id]);return}
 const entered=prompt('اكتب كود الدورة كما حددته الإدارة لجميع القراء (مثال 2027-01):');if(entered===null)return;
 const code=accessCode(entered);
 if(!validAccessCode(code)||Object.values(codes).includes(code)){alert('الكود غير صالح أو مستخدم لدورة أخرى على هذا الهاتف.');return}
 if(!confirm('تثبيت كود '+code+' لهذه الدورة؟ لا يمكن تغييره بعد الاعتماد.'))return;
 operationBusy=true;
 try{codes[id]=code;dataStorage.setItem(ACCESS_CYCLES,JSON.stringify(codes));await flushData();accessRenderSetup()}catch(e){delete codes[id];dataStorage.setItem(ACCESS_CYCLES,JSON.stringify(codes));alert('تعذر تثبيت الدورة. '+e.message)}finally{operationBusy=false}
}
// Legacy rows are exported without inventing timestamps, actor names or readings.
// Their IDs are deterministic from the installation, cycle and append-only position.
function accessReadingReview(e){
 const a=accessString(e.previousReading),b=accessString(e.reading);
 if(e.action!=='completed')return {consumption:null,readingReview:''};
 if(!b)return {consumption:null,readingReview:e.status==='سليم'?'missing_reading':'no_reading_status'};
 if(!a)return {consumption:null,readingReview:'no_previous_reading'};
 const x=Number(a),y=Number(b);
 if(!Number.isFinite(x)||!Number.isFinite(y))return {consumption:null,readingReview:'invalid_reading'};
 if(y<x)return {consumption:null,readingReview:'lower_than_previous'};
 return {consumption:Number((y-x).toFixed(6)),readingReview:''};
}
function accessEvents(a,profile,device,code){
 const bySub=new Map(a.customers.map(c=>[accessSubscription(c.facility),c]));
 const events=(a.transactions||[]).map((e,i)=>{
  if(e.accessRestoredEvent)return {...e.accessRestoredEvent,restored:true};
  const sub=accessSubscription(e.facility),c=bySub.get(sub),legacy=!e.eventId;
  return {eventId:e.eventId||device+'-'+a.cycleId+'-'+(i+1),sequence:i+1,localCycleId:a.cycleId,cycleCode:code,deviceId:device,branchCode:profile.branchCode,readerCode:profile.readerCode,readerName:profile.readerName,customerKey:accessCustomerKey(profile.branchCode,sub),subscription:sub,serial:accessString(e.serial??c?.serial),route:accessString(e.route),region:accessString(e.region),customerName:accessString(e.name),action:e.action,eventAt:accessString(e.at),actor:accessString(e.actor),reason:accessString(e.reason),previousReading:accessString(e.previousReading),oldReading:accessString(e.oldReading),reading:accessString(e.newReading??e.reading),status:accessString(e.status),oldStatus:accessString(e.oldStatus),phone:accessString(e.phone),totalFloors:e.totalFloors??null,activeFloors:e.activeFloors??null,photoId:accessString(e.newPhotoId||e.photoId),oldPhotoId:accessString(e.oldPhotoId),violationPhotoId:accessString(e.violationPhotoId),violationDescription:accessString(e.violationDescription),violationSavedAt:accessString(e.violationSavedAt),legacy,sourceCompleteness:legacy?'legacy_partial':'recorded'};
 });
 // A saved pre-ledger customer may only exist as a snapshot. Never drop it.
 const completedKeys=new Set(events.filter(e=>e.action==='completed').map(e=>JSON.stringify([e.subscription,e.photoId])));
 for(const c of a.customers){
  if(c.saved&&!completedKeys.has(JSON.stringify([accessSubscription(c.facility),accessString(c.original)]))){
   const sub=accessSubscription(c.facility);
   events.push({eventId:device+'-'+a.cycleId+'-legacy-completed-'+(c.original||sub),sequence:0,localCycleId:a.cycleId,cycleCode:code,deviceId:device,branchCode:profile.branchCode,readerCode:profile.readerCode,readerName:profile.readerName,customerKey:accessCustomerKey(profile.branchCode,sub),subscription:sub,serial:accessString(c.serial),route:accessString(c.route),region:accessString(c.region),customerName:accessString(c.name),action:'completed',eventAt:accessString(c.transactionAt),actor:accessString(c.savedBy||c.capture?.reader),reason:'legacy snapshot',previousReading:accessString(c.last),oldReading:'',reading:accessString(c.reading),status:accessString(c.meterStatus),oldStatus:'',phone:accessString(c.phone),totalFloors:c.totalFloors??null,activeFloors:c.activeFloors??null,photoId:accessString(c.original),oldPhotoId:'',violationPhotoId:accessString(c.violationPhoto),violationDescription:accessString(c.violationDescription),violationSavedAt:accessString(c.violationSavedAt),legacy:true,sourceCompleteness:'legacy_partial'});
  }
 }
 // Version 2.1 did not log separately saved violations. Export those still
 // present as explicit legacy snapshots, not fabricated original events.
 const violationIds=new Set(events.map(e=>e.violationPhotoId).filter(Boolean));
 for(const c of a.customers){
  if(c.violationSavedAt&&c.violationPhoto&&!violationIds.has(c.violationPhoto)){
   const sub=accessSubscription(c.facility);
   events.push({eventId:device+'-'+a.cycleId+'-legacy-violation-'+c.violationPhoto,sequence:0,localCycleId:a.cycleId,cycleCode:code,deviceId:device,branchCode:profile.branchCode,readerCode:profile.readerCode,readerName:profile.readerName,customerKey:accessCustomerKey(profile.branchCode,sub),subscription:sub,serial:accessString(c.serial),route:accessString(c.route),region:accessString(c.region),customerName:accessString(c.name),action:'violation',eventAt:accessString(c.violationSavedAt),actor:accessString(c.violationCapture?.reader),reason:'legacy snapshot',previousReading:'',oldReading:'',reading:'',status:accessString(c.meterStatus),oldStatus:'',phone:'',totalFloors:null,activeFloors:null,photoId:'',oldPhotoId:'',violationPhotoId:c.violationPhoto,violationDescription:accessString(c.violationDescription),violationSavedAt:c.violationSavedAt,legacy:true,sourceCompleteness:'legacy_partial'});
  }
 }
 return events.map(e=>e.restored?e:({...e,...accessReadingReview(e)}));
}
function accessRoster(a,p,device,code){return a.customers.map(c=>({customerKey:accessCustomerKey(p.branchCode,c.facility),branchCode:p.branchCode,readerCode:p.readerCode,deviceId:device,cycleCode:code,localCycleId:a.cycleId,subscription:accessSubscription(c.facility),serial:accessString(c.serial??c.id),route:accessString(c.route),routeShort:shortRoute(c.route),region:accessString(c.region),customerName:accessString(c.name),phone:accessString(c.phone),totalFloors:c.totalFloors??null,activeFloors:c.activeFloors??null,previousReading:accessString(c.last)}))}
function accessIds(e){return [...new Set([e.photoId,e.oldPhotoId,e.violationPhotoId].filter(Boolean))]}
function accessFilePart(v,max){return accessString(v).normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,max)||'غير_مسجل'}
function accessPhotoPath(r,e){
 const name=accessFilePart(r.name||e.customerName,65),serial=accessFilePart(r.serial||e.serial,12),route=accessFilePart(r.route||e.route,35),sub=accessFilePart(r.facility||e.subscription,40);
 return 'photos/'+name+'__م_'+serial+'__مسار_'+route+'__اشتراك_'+sub+'__'+accessFilePart(r.id,64)+'.'+evidenceExtension(r.blob);
}
async function accessSHA(blob){const a=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());return Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('')}
const ACCESS_FIELDS={
 Customers:['customerKey','branchCode','readerCode','deviceId','cycleCode','localCycleId','subscription','serial','route','routeShort','region','customerName','phone','totalFloors','activeFloors','previousReading'],
 Events:['eventId','sequence','localCycleId','cycleCode','deviceId','branchCode','readerCode','readerName','customerKey','subscription','serial','route','region','customerName','action','eventAt','actor','reason','previousReading','oldReading','reading','status','oldStatus','phone','totalFloors','activeFloors','photoId','oldPhotoId','violationPhotoId','violationDescription','violationSavedAt','legacy','sourceCompleteness','restored','consumption','readingReview','photoPath','oldPhotoPath','violationPhotoPath'],
 Photos:['photoId','customerKey','subscription','serial','route','region','customerName','kind','capturedAt','capturedBy','captureStatus','source','zoneStatus','assignedRegion','detectedRegion','accuracy','zoneRevision','zoneReason','path','sha256','byteSize','mime','availability'],
 Package:['schemaVersion','packageId','branchCode','readerCode','readerName','deviceId','cycleCode','localCycleId','createdAt','batchGroupId','selectionDate','selectionMode','selectionStart','selectionEnd','selectionTotal','part','eventCount','customerCount','photoCount','missingPhotoCount','completeExport','appVersion','testOnly']
};
function accessSheet(wb,name,rows){
 const fields=ACCESS_FIELDS[name],ws=XLSX.utils.aoa_to_sheet([fields,...rows.map(r=>fields.map(f=>r[f]??''))]);
 // AOA values are explicitly strings for IDs and readings to preserve leading
 // zeros and 20-digit subscriptions. Path cells store real relative paths.
 for(let i=0;i<rows.length;i++)for(let j=0;j<fields.length;j++){
  const field=fields[j],v=rows[i][field];if(!v||!['photoPath','oldPhotoPath','violationPhotoPath','path'].includes(field))continue;
  const cell=ws[XLSX.utils.encode_cell({r:i+1,c:j})];if(cell)cell.l={Target:v,Tooltip:'فتح الصورة الأصلية'};
 }
 ws['!cols']=fields.map(f=>({wch:/Path|path|Id|Key|sha256/.test(f)?42:24}));
 if(rows.length)ws['!autofilter']={ref:ws['!ref']};
 XLSX.utils.book_append_sheet(wb,ws,name);
}
function accessCSV(name,rows){
 const f=ACCESS_FIELDS[name],quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 return '\uFEFF'+[f,...rows.map(r=>f.map(k=>r[k]??''))].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}
function accessArabicReview(wb,events,photos){
 const byId=new Map(photos.map(p=>[p.photoId,p]));
 const headers=['نوع الحركة','المسلسل','المسار الكامل','رقم الاشتراك','اسم المشترك','المنطقة','الحالة','القراءة السابقة','القراءة الحالية','الاستهلاك','رقم الهاتف','إجمالي الأدوار','الأدوار الشغالة','القارئ','وقت الحفظ UTC','نتيجة النطاق','سبب المرتجع','وصف المخالفة','صورة العداد','صورة قديمة','صورة المخالفة'];
 const action={completed:'قراءة مكتملة',returned:'مرتجع',violation:'مخالفة'};
 const rows=[headers,...events.map(e=>[action[e.action]||e.action,e.serial,e.route,e.subscription,e.customerName,e.region,e.status,e.previousReading,e.reading,e.consumption??'',e.phone,e.totalFloors??'',e.activeFloors??'',e.actor,e.eventAt,ZONE_LABELS[byId.get(e.photoId)?.zoneStatus]||'',e.reason,e.violationDescription,e.photoPath,e.oldPhotoPath,e.violationPhotoPath])];
 const ws=XLSX.utils.aoa_to_sheet(rows);
 for(let i=0;i<events.length;i++)for(let j=18;j<=20;j++){const cell=ws[XLSX.utils.encode_cell({r:i+1,c:j})];if(cell?.v)cell.l={Target:cell.v,Tooltip:'فتح الصورة الأصلية'}}
 ws['!cols']=headers.map((_,i)=>({wch:[1,5,6,9,11,12].includes(i)?14:26}));
 if(events.length)ws['!autofilter']={ref:ws['!ref']};
 XLSX.utils.book_append_sheet(wb,ws,'مراجعة عربية');
}
async function accessBuildPart(a,events,start,p,device,code,part,selection={}){
 const zip=new JSZip(),photos=[],map=new Map(),chosen=[];let bytes=0,index=start;
 const archived=typeof accessArchivedPhotos==='function'?accessArchivedPhotos():{};
 for(;index<events.length&&chosen.length<ACCESS_MAX_EVENTS;index++){
  const e=events[index],newPhotos=[];let added=0;
  for(const id of accessIds(e)){
   if(map.has(id))continue;
   const record=await readEvidence(id);
   if(record?.blob?.size)added+=record.blob.size;
   newPhotos.push({id,record});
  }
  if(chosen.length&&bytes+added>ACCESS_MAX_BYTES)break;
  if(added>ACCESS_MAX_BYTES)throw Error('صور معاملة واحدة تتجاوز الحد الآمن للحزمة: '+e.subscription+'؛ احتفظ بالنسخة الأصلية وراجع الإدارة.');
  for(const {id,record:r} of newPhotos){
   const found=!!r?.blob?.size,path=found?accessPhotoPath(r,e):'';
   const prior=Object.prototype.hasOwnProperty.call(archived,id)?archived[id]:null;
   const z=publicZoneResult(r?.location,r?.region||e.region);
   const row={photoId:id,customerKey:e.customerKey,subscription:e.subscription,serial:accessString(r?.serial||e.serial),route:accessString(r?.route||e.route),region:accessString(r?.region||e.region),customerName:accessString(r?.name||e.customerName),kind:accessString(r?.kind),capturedAt:accessString(r?.at),capturedBy:accessString(r?.reader),captureStatus:accessString(r?.status),source:accessString(r?.source),zoneStatus:z.status,assignedRegion:z.assignedRegion,detectedRegion:z.detectedRegion,accuracy:z.accuracy,zoneRevision:z.zoneRevision,zoneReason:z.reason,path,sha256:found?await accessSHA(r.blob):'',byteSize:found?r.blob.size:0,mime:found?r.blob.type:'',availability:found?'present':'missing'};
   if(prior){
    Object.assign(row,prior,{path,availability:found?'present':prior.availability});
    if(found&&await accessSHA(r.blob)!==prior.sha256)throw Error('بصمة صورة مستعادة غير مطابقة: '+id);
   }
   if(found){zip.file(path,new Uint8Array(await r.blob.arrayBuffer()),{compression:'STORE'});bytes+=r.blob.size}
   photos.push(row);map.set(id,row);
  }
  chosen.push({...e,photoPath:map.get(e.photoId)?.path||'',oldPhotoPath:map.get(e.oldPhotoId)?.path||'',violationPhotoPath:map.get(e.violationPhotoId)?.path||''});
 }
 const roster=accessRoster(a,p,device,code);const keys=new Set();for(const c of roster){if(!c.subscription||keys.has(c.customerKey))throw Error('رقم اشتراك فارغ أو مكرر في الكشف السابق: '+c.subscription+'؛ راجع الإدارة ولا تدمج البيانات تلقائيًا.');keys.add(c.customerKey)}
 const meta={schemaVersion:1,packageId:evidenceId(),branchCode:p.branchCode,readerCode:p.readerCode,readerName:p.readerName,deviceId:device,cycleCode:code,localCycleId:a.cycleId,createdAt:new Date().toISOString(),batchGroupId:selection.groupId||'',selectionDate:selection.date||'',selectionMode:selection.pendingOnly?'unconfirmed':'all',selectionStart:start,selectionEnd:index,selectionTotal:events.length,part,eventCount:chosen.length,customerCount:roster.length,photoCount:photos.length,missingPhotoCount:photos.filter(x=>x.availability==='missing').length,completeExport:index>=events.length,appVersion:'2.3.1',testOnly:typeof ACCESS_RECOVERY_HISTORY!=='undefined'&&accessJSON(ACCESS_RECOVERY_HISTORY,null)?.testOnly===true};
 const wb=XLSX.utils.book_new();
 accessSheet(wb,'Package',[meta]);accessSheet(wb,'Customers',roster);accessSheet(wb,'Events',chosen);accessSheet(wb,'Photos',photos);accessArabicReview(wb,chosen,photos);
 zip.file('access.xlsx',XLSX.write(wb,{bookType:'xlsx',type:'array',compression:true}));
 zip.file('manifest.json',JSON.stringify({...meta,selectionStart:start,selectionEnd:index,selectionTotal:events.length}));
 // JSON preserves exact field types and is a non-Excel fallback for the importer.
 zip.file('exchange.json',JSON.stringify({package:meta,customers:roster,events:chosen,photos}));
 for(const [name,rows] of Object.entries({Package:[meta],Customers:roster,Events:chosen,Photos:photos}))zip.file('staging/'+name+'.csv',accessCSV(name,rows));
 zip.file('staging/fields.json',JSON.stringify(ACCESS_FIELDS));
 zip.file('README_AR.txt','حزمة تسليم Access v1. فك الضغط بالكامل. افتح access.xlsx. لا تستورد الصور داخل Access؛ احتفظ بالمسارات النسبية. الملف exchange.json مطابق للبيانات. لا تُعتبر الحزمة مستلمة إلا بعد تأكيد الإدارة. توجد نسخ CSV UTF-8 في staging للاستيراد الصريح، وليس لفتح أرقام الاشتراكات الطويلة في Excel. لا تحتوي على كلمات مرور. الصور المفقودة معلّمة للمراجعة. archived تعني أن الأصل محفوظ في Access، وليس مفقودًا؛ تحقق من البصمة في الأرشيف.');
 const blob=new Blob([await zip.generateAsync({type:'uint8array',compression:'STORE'})],{type:'application/zip'});
 return {blob,meta,next:index,events:chosen};
}
function accessStatus(t){for(const id of ['accessExportStatus','exportStatus','accessDialogStatus']){const e=document.getElementById(id);if(e)e.textContent=t}}
function accessOpenExport(){
 if(captureBusy||operationBusy)return;
 if(!accessProfile()){alert('عرّف كود القارئ من Administrator أولاً.');return}
 const select=document.getElementById('accessExportCycle');select.replaceChildren();
 for(const a of accessCyclesList()){const code=accessCodes()[a.cycleId];if(!code)continue;const o=document.createElement('option');o.value=a.cycleId;o.textContent=code+' — '+a.name;select.append(o)}
 if(!select.options.length){alert('لم يتم اعتماد كود دورة العمل من Administrator.');return}
 accessReceiptStats();if(accessPlan){const x=accessPlan;accessStatus('الحزمة التالية: '+(x.part)+' · المتبقي '+(x.events.length-x.index)+' حركة')}
 document.getElementById('accessExportDialog').showModal();
}
function accessResetPlan(){if(operationBusy)return;accessPlan=null;accessStatus('حدد الدورة واليوم أو اختر كل الحركات.')}
async function accessShare(blob,fileName){
 const native=nativePlugins();
 if(!native){download(fileName,'application/zip',blob);return 'download'}
 const fs=native.Filesystem,share=native.Share;
 if(!fs?.writeFile||!fs?.appendFile)throw Error('إضافة حفظ ومشاركة Android غير متاحة في هذه النسخة.');
 // Chunked writes avoid transferring an entire large Base64 ZIP through the bridge.
 const path=fileName,chunk=192*1024;
 // Clear obsolete exchange cache files, not original photos/state. Never erase
 // a newly shared file while another application may still be reading it.
 try{const listing=await fs.readdir({path:'',directory:'CACHE'});for(const entry of listing.files||[])if(entry.name?.startsWith('Access_')&&entry.name.endsWith('.zip')&&entry.mtime&&Date.now()-entry.mtime>86400000)await fs.deleteFile({path:entry.name,directory:'CACHE'})}catch(_){}
 try{
  for(let offset=0;offset<blob.size;offset+=chunk){
   const data=new Uint8Array(await blob.slice(offset,offset+chunk).arrayBuffer());
   let binary='';for(let i=0;i<data.length;i+=8192)binary+=String.fromCharCode(...data.subarray(i,i+8192));
   const call={path,directory:'CACHE',data:btoa(binary)};
   if(offset===0)await fs.writeFile(call);else await fs.appendFile(call);
  }
  // Expose a finished package to MTP/USB without requiring a share-sheet
  // save. A partial copy never has the .zip extension. If scoped storage
  // denies Documents access, preserve the existing share workflow.
  if(fs.mkdir&&fs.copy&&fs.stat&&fs.rename){
   const dir='QareAladad/Outbox',dest=dir+'/'+fileName,partial=dest+'.partial';
   try{
    try{await fs.mkdir({path:dir,directory:'DOCUMENTS',recursive:true})}catch(_){}
    await fs.copy({from:path,directory:'CACHE',to:partial,toDirectory:'DOCUMENTS'});
    const staged=await fs.stat({path:partial,directory:'DOCUMENTS'});
    if(Number(staged.size)!==blob.size)throw Error('حجم ملف التصدير غير مطابق.');
    await fs.rename({from:partial,directory:'DOCUMENTS',to:dest,toDirectory:'DOCUMENTS'});
    const final=await fs.stat({path:dest,directory:'DOCUMENTS'});
    if(Number(final.size)!==blob.size)throw Error('تعذر التحقق من الملف النهائي.');
    try{await fs.deleteFile({path,directory:'CACHE'})}catch(_){}
    return 'usb';
   }catch(e){console.warn('Documents outbox unavailable; use share',e);try{await fs.deleteFile({path:partial,directory:'DOCUMENTS'})}catch(_){}}
  }
  if(!fs.getUri||!share?.share)throw Error('المشاركة غير متاحة؛ لم يُؤكد حفظ الملف.');
  const {uri}=await fs.getUri({path,directory:'CACHE'});
  await share.share({title:'تسليم قراءات العدادات',files:[uri],dialogTitle:'احفظ أو شارك حزمة القراءات مع الإدارة'});
  return 'shared';
 }catch(e){throw Error('تعذرت المشاركة أو أُلغيت. أعد المحاولة؛ لم تُعلّم الحركات كمستلمة. '+(e.message||''))}
}
async function accessExportNext(){
 if(captureBusy||operationBusy)return;
 const id=document.getElementById('accessExportCycle').value,date=document.getElementById('accessExportDate').value;
 const pendingOnly=document.getElementById('accessPendingOnly').checked;
 const p=accessProfile(),device=accessDevice(),code=accessCodes()[id],a=accessFindCycle(id);
 if(!p||!device||!code||!a||!window.JSZip||!window.XLSX){alert('إعداد التصدير غير مكتمل.');return}
 operationBusy=true;const btn=document.getElementById('accessNext'),sel=document.getElementById('accessExportCycle'),dt=document.getElementById('accessExportDate');btn.disabled=true;sel.disabled=true;dt.disabled=true;document.getElementById('accessPendingOnly').disabled=true;
 try{
  await flushData();
  if(!accessPlan||accessPlan.id!==id||accessPlan.date!==date||accessPlan.pendingOnly!==pendingOnly){
   const all=accessEvents(a,p,device,code),receipts=accessReceipts(),events=all.filter(e=>(!date||accessCairoDate(e.eventAt)===date)&&(!pendingOnly||!receipts[e.eventId]));
   // Freeze the selection while exporting consecutive batches.
   accessPlan={id,date,pendingOnly,groupId:evidenceId(),a:JSON.parse(JSON.stringify(a)),events,index:0,part:1};
  }
  const plan=accessPlan;
  accessStatus('جارٍ تجهيز الجزء '+plan.part+' ...');
  const result=await accessBuildPart(plan.a,plan.events,plan.index,p,device,code,plan.part,plan);
  const filename='Access_'+p.branchCode+'_'+p.readerCode+'_'+code+'_P'+plan.part+'_'+result.meta.packageId+'.zip';
  await accessRememberPackage(result);
  const destination=await accessShare(result.blob,filename);
  plan.index=result.next;plan.part++;
  const remaining=plan.events.length-plan.index;
  accessStatus((destination==='usb'?'تم الحفظ في مجلد التسليم بالكابل Documents/QareAladad/Outbox. ':destination==='shared'?'تحقق من حفظ الملف عبر المشاركة. ':'تم تجهيز ملف التنزيل. ')+'تم تجهيز '+result.meta.eventCount+' حركة و'+result.meta.photoCount+' صورة'+(result.meta.missingPhotoCount?' — مفقود '+result.meta.missingPhotoCount+' للمراجعة':'')+'. '+(remaining?'المتبقي '+remaining+' حركة؛ اضغط تصدير الجزء التالي.':'انتهت أجزاء الاختيار. تأكد من وصولها للإدارة.')+' لا يُحذف شيء من الهاتف.');
  if(!remaining)accessPlan=null;
 }catch(e){console.error(e);accessStatus('تعذر التصدير: '+(e.message||e));alert('لم يتم تأكيد تسليم الحزمة. '+(e.message||e))}
 finally{operationBusy=false;btn.disabled=false;sel.disabled=false;dt.disabled=false;document.getElementById('accessPendingOnly').disabled=false}
}
function accessCairoDate(value){if(!value)return '';const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-')}
// Exact input parsing: never silently coerce a long subscription to a Number.
function accessImportCell(v,label){
 if(v===null||v===undefined)return '';
 if(typeof v==='number'&&(!Number.isSafeInteger(v)||Math.abs(v)>=1e15))throw Error('عمود '+label+' يحتوي رقماً طويلاً مخزنًا كرقم في Excel؛ اضبطه كنص وانقل الرقم الأصلي قبل الاستيراد.');
 return accessString(v);
}
function accessParseCSV(text){
 text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],value='',quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){value+='"';i++}else if(ch==='"')quoted=false;else value+=ch}
 else if(ch==='"'&&!value)quoted=true;else if(ch===','){row.push(value);value=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(value);rows.push(row);row=[];value=''}else value+=ch}
 if(quoted)throw Error('CSV غير صالح: علامة اقتباس غير مغلقة.');if(value||row.length){row.push(value);rows.push(row)}return rows.filter(r=>r.some(v=>accessString(v)));
}
function accessHeader(v){return accessString(v).toLowerCase().replace(/[أإآ]/g,'ا').replace(/[\s_\-]+/g,'')}
function accessRowsFromTable(rows){
 const head=rows[0]||[],norm=head.map(accessHeader);
 const aliases=[['مسلسل','المسلسل','م','رقمالمسلسل','serial'],['مسار','المسار','رقمالمسار','route'],['اشتراك','رقمالاشتراك','منشاة','رقمالمنشاة','facility','subscription','subscriptionnumber'],['اسم','الاسم','اسمالعميل','اسمالمشترك','مشترك','العميل','customername','name']].map(a=>a.map(accessHeader));
 const col=aliases.map(a=>norm.findIndex(v=>a.includes(v)));
 if(col.some(x=>x<0))throw Error('رؤوس الملف المطلوبة: مسلسل، مسار، رقم الاشتراك، اسم المشترك.');
 return rows.slice(1).filter(r=>r.some(v=>accessString(v))).map((r,i)=>({id:i+1,serial:accessImportCell(r[col[0]],'المسلسل'),route:accessImportCell(r[col[1]],'المسار'),facility:accessImportCell(r[col[2]],'رقم الاشتراك'),name:accessImportCell(r[col[3]],'اسم المشترك'),last:'',reading:'',original:'',marked:'',saved:false,meterStatus:'سليم'}));
}
async function accessImportRows(f){
 if(/\.xlsx?$/i.test(f.name)){
  if(!window.XLSX)throw Error('مكتبة Excel غير متاحة.');
  const wb=XLSX.read(await f.arrayBuffer(),{type:'array'}),ws=wb.Sheets[wb.SheetNames[0]];
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:'',blankrows:true});
  const range=XLSX.utils.decode_range(ws['!ref']||'A1:A1');
  for(let i=1;i<rows.length;i++)for(let j=0;j<rows[i].length;j++){
   const cell=ws[XLSX.utils.encode_cell({r:range.s.r+i,c:range.s.c+j})];
   if(typeof rows[i][j]==='number'&&Number.isSafeInteger(rows[i][j])&&Math.abs(rows[i][j])<1e15&&/^0[0-9]+$/.test(cell?.w||''))rows[i][j]=cell.w;
  }
  return accessRowsFromTable(rows);
 }
 const txt=await f.text();
 if(/\.json$/i.test(f.name)){
  const rows=JSON.parse(txt);if(!Array.isArray(rows))throw Error('ملف JSON يجب أن يكون قائمة مشتركين، وليس نسخة احتياطية.');
  return accessRowsFromTable([['serial','route','subscription','name'],...rows.map(c=>[c.serial,c.route,c.facility??c.subscription,c.name])]);
 }
 return accessRowsFromTable(accessParseCSV(txt));
}
function accessValidateRoster(incoming,existing){
 const seen=new Set(existing.map(c=>accessSubscription(c.facility)));
 return incoming.map((c,i)=>{
  const sub=accessSubscription(c.facility),route=accessSubscription(c.route),serial=accessSubscription(c.serial);
  if(!sub||!route||!serial||!accessString(c.name))throw Error('بيانات ناقصة في صف '+(i+1)+'؛ يلزم المسلسل والمسار والاشتراك والاسم.');
  if(!/^\d+$/.test(sub)||!/^\d+$/.test(route)||!/^\d+$/.test(serial))throw Error('أرقام غير صالحة في صف '+(i+1)+'؛ حافظ على الرقم الكامل كنص.');
  if(seen.has(sub))throw Error('رقم اشتراك مكرر: '+sub+'؛ لم يتم إضافة أي صف من الملف.');
  seen.add(sub);return {...c,facility:sub,route,serial,name:accessString(c.name)};
 });
}
function accessReading(v){
 const s=accessSubscription(v).replace(/٫/g,'.');
 if(!s)return '';
 if(!/^\d+(?:\.\d+)?$/.test(s)||!Number.isFinite(Number(s)))throw Error('أدخل قراءة رقمية صحيحة غير سالبة.');
 return s;
}
const ACCESS_HANDOFF='qare_access_handoffs_v1',ACCESS_RECEIPTS='qare_access_receipts_v1';
function accessHandoffs(){return accessJSON(ACCESS_HANDOFF,{})}
function accessReceipts(){return accessJSON(ACCESS_RECEIPTS,{})}
async function accessRememberPackage(result){
 const h=accessHandoffs(),m=result.meta;
 h[m.packageId]={...m,eventIds:result.events.map(e=>e.eventId)};
 dataStorage.setItem(ACCESS_HANDOFF,JSON.stringify(h));await flushData();
}
function accessReceiptStats(){
 const el=document.getElementById('accessReceiptStatus');if(!el)return;
 const p=accessProfile(),code=accessCodes()[cycleId],a={cycleId,name:currentCycle,customers,transactions:getTransactionLog()};
 if(!p||!code||!a){el.textContent='لم يتم إعداد القارئ والدورة.';return}
 const receipts=accessReceipts(),events=accessEvents(a,p,accessDevice(),code);
 const confirmed=events.filter(e=>receipts[e.eventId]).length;
 const lastByCustomer=new Map();for(const e of events)if(e.action==='completed'||e.action==='returned')lastByCustomer.set(e.customerKey,e);
 const done=a.customers.filter(c=>c.saved),received=done.filter(c=>{const e=lastByCustomer.get(accessCustomerKey(p.branchCode,c.facility));return e?.action==='completed'&&!!receipts[e.eventId]}).length;
 const last=events.reduce((v,e)=>{const d=receipts[e.eventId]?.confirmedAt||'';return d>v?d:v},'');
 const fmt=last&&Number.isFinite(Date.parse(last))?new Date(last).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'لا يوجد تأكيد بعد';
 el.textContent='آخر تأكيد استلام: '+fmt+' | عدادات مؤكدة: '+received+' | قراءات محفوظة غير مؤكدة: '+(done.length-received)+' | متبقي للقراءة: '+(a.customers.length-done.length)+' | حركات غير مؤكدة: '+(events.length-confirmed);
 const h=typeof ACCESS_RECOVERY_HISTORY!=='undefined'?accessJSON(ACCESS_RECOVERY_HISTORY,null):null;if(h?.testOnly)el.textContent+=' — بيانات اختبار فقط.';
}
function accessValidateReceipt(receipt,handoffs,device){
 if(receipt?.schemaVersion!==1||!validAccessCode(receipt.branchCode)||!validAccessCode(receipt.readerCode)||receipt.deviceId!==device||!Array.isArray(receipt.events))throw Error('صيغة إيصال غير صالحة أو تخص جهازًا آخر.');
 const h=handoffs[receipt.packageId];if(!h||h.branchCode!==receipt.branchCode||h.readerCode!==receipt.readerCode||h.cycleCode!==receipt.cycleCode||h.deviceId!==device)throw Error('الإيصال لا يطابق حزمة مسجلة من هذا الهاتف.');
 const ids=new Set(h.eventIds),seen=new Set();
 for(const r of receipt.events){
  if(!ids.has(r.eventId)||seen.has(r.eventId)||!['accepted','duplicate','review','rejected'].includes(r.status))throw Error('الإيصال يحتوي حركة غير موجودة في الحزمة أو حالة غير صالحة.');
  seen.add(r.eventId);
 }
 return receipt.events.filter(r=>['accepted','duplicate'].includes(r.status));
}
async function accessImportReceipt(input){
 const file=input.files?.[0];input.value='';if(!file||captureBusy||operationBusy||!activeReader())return;
 if(!requireAdminPassword('تأكيد إيصال Access'))return;
 if(file.size>2*1024*1024){alert('إيصال كبير بصورة غير متوقعة.');return}
 operationBusy=true;const prior=dataStorage.getItem(ACCESS_RECEIPTS);
 try{
  const r=JSON.parse(await file.text()),accepted=accessValidateReceipt(r,accessHandoffs(),accessDevice());
  if(!confirm('إيصال '+r.packageId+' يقرّ استلام '+accepted.length+' حركة. اعتمد فقط إذا كان صادرًا من إدارة Access.'))return;
  const confirmed=accessReceipts();for(const e of accepted)confirmed[e.eventId]={packageId:r.packageId,confirmedAt:new Date().toISOString(),status:e.status};
  dataStorage.setItem(ACCESS_RECEIPTS,JSON.stringify(confirmed));await flushData();
  accessReceiptStats();alert('تم تسجيل تأكيد الاستلام محليًا. لا تُحذف القراءات أو الصور.');
 }catch(e){prior===null?dataStorage.removeItem(ACCESS_RECEIPTS):dataStorage.setItem(ACCESS_RECEIPTS,prior);alert(e.message||'لم يتم قبول الإيصال')}
 finally{operationBusy=false}
}
