'use strict';
// Access recovery: only a manager-approved snapshot of centrally accepted data.
// Installation identity stays NEW. Restored events keep their ORIGINAL provenance.
const ACCESS_RECOVERED_PHOTOS='qare_access_recovered_photos_v1';
const ACCESS_RECOVERY_HISTORY='qare_access_recovery_history_v1';
const RECOVERY_MAX_JSON=32*1024*1024,RECOVERY_MAX_PHOTOS=48*1024*1024;
const recoveryOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function accessArchivedPhotos(){return accessJSON(ACCESS_RECOVERED_PHOTOS,{})}
function recoveryId(v){return typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,254}$/.test(v)&&!['constructor','prototype'].includes(v)}
function recoveryDate(v){return typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)&&Number.isFinite(Date.parse(v))}
function recoveryCheck(ok,message){if(!ok)throw Error(message)}
function recoveryText(v,label,max=255){recoveryCheck(typeof v==='string'&&v.length<=max,'حقل غير صالح: '+label);return v}
function recoveryFloor(v){recoveryCheck(v==null||(Number.isInteger(v)&&v>=0&&v<=10000),'بيانات الأدوار غير صالحة.');return v??null}
function recoveryFields(row,fields){const out={};for(const key of fields)if(recoveryOwn(row,key))out[key]=row[key];return out}
function recoveryPhotoMeta(p){
 const row=recoveryFields(p,ACCESS_FIELDS.Photos);
 recoveryCheck(recoveryId(row.photoId)&&typeof row.customerKey==='string'&&typeof row.subscription==='string','معرّف صورة أو مشترك غير صالح.');
 recoveryCheck(['present','archived','missing'].includes(row.availability),'حالة صورة غير صالحة.');
 if(row.availability!=='missing')recoveryCheck(/^[a-f0-9]{64}$/.test(row.sha256)&&Number.isInteger(row.byteSize)&&row.byteSize>0&&['image/jpeg','image/png','image/webp'].includes(row.mime),'بصمة أو نوع الصورة غير صالح.');
 return row;
}
function recoveryCapture(p,localCycle,c,kind){
 if(!p)return null;
 return {id:p.photoId,restored:true,source:p.source||'access-archive',kind:p.kind||kind,cycleId:localCycle,customerKey:identityOf(c),name:p.customerName||c.name,serial:p.serial||c.serial,facility:c.facility,route:p.route||c.route,region:p.region||c.region,status:p.captureStatus||c.meterStatus,reader:p.capturedBy||'',at:p.capturedAt||'',location:{status:p.zoneStatus||'legacy',assignedRegion:p.assignedRegion||c.region,detectedRegion:p.detectedRegion||'',accuracy:p.accuracy??null,zoneRevision:p.zoneRevision||'',reason:p.zoneReason||''}};
}
function recoveryValidate(raw,profile,existingCode){
 recoveryCheck(raw&&raw.format==='qare-access-recovery'&&raw.schemaVersion===1,'هذا ليس ملف استعادة Access معتمد الصيغة.');
 recoveryCheck(profile&&raw.branchCode===profile.branchCode&&raw.readerCode===profile.readerCode,'الملف لا يخص كود الفرع والقارئ المثبتين على الهاتف.');
 recoveryCheck(raw.readerName===profile.readerName,'اسم القارئ مختلف. راجع الإدارة قبل الاستعادة.');
 recoveryCheck(validAccessCode(raw.cycleCode)&&(!existingCode||existingCode===raw.cycleCode)&&recoveryId(raw.localCycleId)&&recoveryId(raw.restoreId)&&recoveryDate(raw.acceptedThrough),'كود الدورة غير مطابق أو بيانات الاستعادة ناقصة.');
 recoveryCheck(Array.isArray(raw.customers)&&raw.customers.length>0&&raw.customers.length<=20000&&Array.isArray(raw.events)&&raw.events.length<=100000&&Array.isArray(raw.photos)&&raw.photos.length<=200000,'كشف الاستعادة ناقص أو أكبر من الحد الآمن.');
 recoveryCheck(raw.customerCount===raw.customers.length&&raw.eventCount===raw.events.length&&raw.photoCount===raw.photos.length,'عدادات الملف غير مطابقة. اطلب نسخة جديدة من الإدارة.');
 const map=new Map(),ids=new Set(),photoMap=new Map(),seq=new Map(),records=[],receipts=Object.create(null),photos=Object.create(null);
 const list=raw.customers.map((row,i)=>{
  recoveryCheck(row&&typeof row==='object','صف مشترك غير صالح.');
  const sub=recoveryText(row.subscription,'رقم الاشتراك'),serial=recoveryText(row.serial,'المسلسل'),route=recoveryText(row.route,'المسار'),name=recoveryText(row.customerName,'الاسم'),region=recoveryText(row.region,'المنطقة');
  const key=accessCustomerKey(profile.branchCode,sub);
  recoveryCheck(/^\d+$/.test(sub)&&/^\d+$/.test(serial)&&/^\d+$/.test(route)&&name.trim()&&region.trim()&&row.customerKey===key&&!map.has(key),'بيانات مشترك ناقصة أو اشتراك مكرر: '+sub);
  recoveryCheck(row.branchCode===profile.branchCode&&row.readerCode===profile.readerCode&&row.cycleCode===raw.cycleCode,'كشف المشتركين لا يطابق القارئ والدورة.');
  const total=recoveryFloor(row.totalFloors),active=recoveryFloor(row.activeFloors);
  recoveryCheck(total===null||active===null||active<=total,'الأدوار الشغالة تتجاوز الإجمالي.');
  const c={id:i+1,serial,route,facility:sub,name,region,last:accessReading(recoveryText(row.previousReading??'','القراءة السابقة')),phone:recoveryText(row.phone??'','الهاتف'),totalFloors:total,activeFloors:active,saved:false,reading:'',original:'',marked:'',meterStatus:'سليم'};
  map.set(key,c);return c;
 });
 for(const p of raw.photos){
  const row=recoveryPhotoMeta(p);
  recoveryCheck(!photoMap.has(row.photoId)&&map.has(row.customerKey)&&row.customerKey===accessCustomerKey(profile.branchCode,row.subscription),'صورة مكررة أو لا تخص المشترك.');
  if(row.path)recoveryCheck(/^photos\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(row.path)&&!row.path.includes('..')&&row.availability==='present','مسار صورة غير صالح في الاستعادة.');
  photoMap.set(row.photoId,row);
  photos[row.photoId]={...row,path:'',availability:row.availability==='missing'?'missing':'archived'};
 }
 for(const input of raw.events){
  const e=recoveryFields(input,ACCESS_FIELDS.Events),c=map.get(e.customerKey);
  recoveryCheck(recoveryId(e.eventId)&&!ids.has(e.eventId)&&c&&e.subscription===c.facility,'حركة مكررة أو غير مرتبطة بالمشترك.');
  recoveryCheck(e.branchCode===profile.branchCode&&e.readerCode===profile.readerCode&&e.cycleCode===raw.cycleCode&&recoveryId(e.deviceId)&&recoveryId(e.localCycleId),'هوية الحركة لا تطابق القارئ والدورة.');
  recoveryCheck(['completed','returned','violation'].includes(e.action)&&Number.isInteger(e.sequence)&&e.sequence>=0&&(e.sequence>0||e.legacy===true),'نوع الحركة أو ترتيبها غير صالح.');
  const source=e.deviceId+'|'+e.localCycleId,prev=seq.get(source)||0;
  if(e.sequence){recoveryCheck(e.sequence>prev,'ترتيب الحركات غير صحيح.');seq.set(source,e.sequence)}
  recoveryCheck(e.legacy===true?(!e.eventAt||recoveryDate(e.eventAt)):recoveryDate(e.eventAt),'تاريخ حركة غير صالح.');
  for(const field of ['reading','oldReading','previousReading']){if(e[field]!=null&&e[field]!==''){recoveryText(e[field],field);accessReading(e[field])}}
  for(const field of ['photoId','oldPhotoId','violationPhotoId'])if(e[field])recoveryCheck(photoMap.get(e[field])?.customerKey===e.customerKey,'مرجع صورة حركة غير مطابق للمشترك.');
  if(e.action==='completed'){
   recoveryCheck(typeof e.status==='string'&&e.status.length>0&&(e.reading!==''&&e.reading!=null||noReadingAllowed(e.status)||e.legacy),'حالة أو قراءة مكتملة غير صالحة.');
   c.saved=true;c.reading=e.reading??'';c.meterStatus=e.status;c.transactionAt=e.eventAt||null;c.savedBy=e.actor||'';c.original=e.photoId||'';c.capture=recoveryCapture(photoMap.get(c.original),raw.localCycleId,c,'meter');c.priorCompletion=null;
  }else if(e.action==='returned'){
   recoveryCheck(c.saved,'حركة مرتجع بدون قراءة أصلية في سجل الاستعادة.');
   c.priorCompletion={reading:e.oldReading||c.reading,status:e.oldStatus||c.meterStatus,photoId:e.oldPhotoId||c.original,capture:c.capture,by:c.savedBy,at:c.transactionAt,reason:e.reason||''};
   c.saved=false;c.reading='';c.original='';c.capture=null;c.savedBy='';c.transactionAt=null;
  }
  if(e.violationPhotoId){
   c.violationPhoto=e.violationPhotoId;c.violationDescription=e.violationDescription||'';c.violationSavedAt=e.violationSavedAt||e.eventAt;c.violationCapture=recoveryCapture(photoMap.get(e.violationPhotoId),raw.localCycleId,c,'violation');if(c.violationCapture)c.violationCapture.restoredDescription=c.violationDescription;
  }
  // Keep the accepted record exactly as received for idempotent re-export.
  ids.add(e.eventId);receipts[e.eventId]={packageId:raw.restoreId,confirmedAt:raw.acceptedThrough,status:'accepted',restored:true};
  records.push({customerId:c.id,eventId:e.eventId,facility:e.subscription,serial:e.serial,name:e.customerName,route:e.route,region:e.region,action:e.action,at:e.eventAt,actor:e.actor,reason:e.reason,reading:e.reading,newReading:e.reading,previousReading:e.previousReading,oldReading:e.oldReading,oldStatus:e.oldStatus,status:e.status,photoId:e.photoId,newPhotoId:e.photoId,oldPhotoId:e.oldPhotoId,violationPhotoId:e.violationPhotoId,violationDescription:e.violationDescription,violationSavedAt:e.violationSavedAt,accessRestoredEvent:e});
 }
 const done=list.filter(c=>c.saved).length;
 recoveryCheck(raw.completedCount===done,'عدد القراءات المكتملة لا يطابق سجل الحركات المقبول.');
 return {raw,customers:list,transactions:records,receipts,photos,photoMap,done,records:[]};
}
async function recoveryRead(file,profile,existingCode){
 recoveryCheck(file.size>0&&file.size<=RECOVERY_MAX_JSON+RECOVERY_MAX_PHOTOS+1024*1024,'حزمة كبيرة جدًا؛ اطلب ملف الاستعادة بدون الصور.');
 let raw,zip=null;
 if(/\.zip$/i.test(file.name)){
  recoveryCheck(!!window.JSZip,'مكتبة ZIP غير متاحة.');
  zip=await JSZip.loadAsync(await file.arrayBuffer());
  for(const entry of Object.values(zip.files))recoveryCheck(!entry.unsafeOriginalName||entry.unsafeOriginalName===entry.name,'مسار غير آمن في ZIP.');
  const entry=zip.file('restore.json');
  recoveryCheck(entry&&entry._data?.uncompressedSize<=RECOVERY_MAX_JSON,'ملف restore.json مفقود أو كبير.');
  raw=JSON.parse(await entry.async('string'));
 }else{recoveryCheck(file.size<=RECOVERY_MAX_JSON,'ملف JSON كبير جدًا.');raw=JSON.parse(await file.text())}
 const plan=recoveryValidate(raw,profile,existingCode);
 let bytes=0;const paths=new Set();
 for(const p of plan.photoMap.values()){
  if(!p.path)continue;
  recoveryCheck(zip&&!paths.has(p.path),'ملف صورة غير موجود أو مكرر.');paths.add(p.path);
  const entry=zip.file(p.path);
  recoveryCheck(entry&&entry._data?.uncompressedSize===p.byteSize&&bytes+p.byteSize<=RECOVERY_MAX_PHOTOS,'حجم الصورة غير مطابق أو يتجاوز الحد.');
  const blob=new Blob([await entry.async('uint8array')],{type:p.mime});
  recoveryCheck(blob.size===p.byteSize&&await accessSHA(blob)===p.sha256,'بصمة صورة غير مطابقة: '+p.photoId);
  const customer=plan.customers.find(c=>c.facility===p.subscription),meta=recoveryCapture(p,raw.localCycleId,customer,p.kind);
  // No restored image can satisfy the fresh camera gate.
  plan.records.push({...meta,blob,thumbnail:blob});bytes+=blob.size;
 }
 if(zip)for(const entry of Object.values(zip.files))if(!entry.dir)recoveryCheck(entry.name==='restore.json'||paths.has(entry.name),'ملف زائد غير متوقع في حزمة الاستعادة.');
 return plan;
}
function recoveryEmptyPhone(){
 return customers.length===0&&getTransactionLog().length===0&&getCycleArchives().length===0&&Object.keys(accessReceipts()).length===0&&Object.keys(accessHandoffs()).length===0&&!dataStorage.getItem(ACCESS_RECOVERY_HISTORY);
}
async function recoveryCommit(plan){
 recoveryCheck(recoveryEmptyPhone(),'الهاتف يحتوي بيانات. لا يمكن الاستعادة فوقها منعًا لفقد الشغل؛ اطلب من الإدارة تجهيز هاتف فارغ.');
 await flushData();
 recoveryCheck((await evidenceIds()).length===0,'الهاتف يحتوي صورًا سابقة. احفظها وراجع الإدارة قبل الاستعادة.');
 const r=plan.raw,history={restoreId:r.restoreId,cycleCode:r.cycleCode,acceptedThrough:r.acceptedThrough,restoredAt:new Date().toISOString(),testOnly:r.testOnly===true};
 const writes=new Map([[DBKEY,JSON.stringify(plan.customers)],[TXKEY,JSON.stringify(plan.transactions)],[ACCESS_CYCLES,JSON.stringify({[r.localCycleId]:r.cycleCode})],[ACCESS_RECEIPTS,JSON.stringify(plan.receipts)],[ACCESS_RECOVERED_PHOTOS,JSON.stringify(plan.photos)],[ACCESS_RECOVERY_HISTORY,JSON.stringify(history)],['gharbia_meter_current_cycle',r.cycleName||('دورة '+r.cycleCode)],['gharbia_meter_cycle_id_v2',r.localCycleId]]);
 const db=await openEvidenceDB();
 try{
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['state',EVIDENCE_STORE],'readwrite'),st=tx.objectStore('state'),ev=tx.objectStore(EVIDENCE_STORE);
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('ألغيت الاستعادة؛ لم تتغير البيانات.'));
   try{for(const [k,v] of writes)st.put(v,k);for(const rec of plan.records)ev.add(rec)}catch(e){tx.abort();reject(e)}
  });
 }finally{db.close()}
 // Do not mutate the in-memory app unless the complete transaction committed.
 for(const [k,v] of writes){stateCache.set(k,v);dirtyState.delete(k)}
 customers=plan.customers;currentCycle=writes.get('gharbia_meter_current_cycle');cycleId=r.localCycleId;
 current=0;selectedCustomerIds.clear();selectedRegionFilter='all';selectedRouteFilter='all';customerVisibleCount=20;accessPlan=null;
}
async function accessRestoreFromFile(input){
 const file=input.files?.[0];input.value='';
 if(!file||captureBusy||operationBusy||!zoneAdminActive())return;
 if(!requireAdminPassword('استعادة بيانات من Access'))return;
 if(!accessProfile()){alert('عرّف الفرع والقارئ أولاً بنفس الأكواد القديمة.');return}
 if(!recoveryEmptyPhone()){alert('يوجد شغل أو كشف على الهاتف. الاستعادة الكاملة متاحة لهاتف فارغ فقط منعًا لفقد الشغل. سلّم البيانات واحتفظ بنسخة مستقلة أولاً.');return}
 operationBusy=true;
 const out=document.getElementById('accessRestoreStatus');out.textContent='جارٍ فحص الملف…';let applied=false;
 try{
  const plan=await recoveryRead(file,accessProfile(),accessCodes()[cycleId]);
  const r=plan.raw;
  out.textContent='المشتركون: '+plan.customers.length+' | تمت القراءة: '+plan.done+' | المتبقي: '+(plan.customers.length-plan.done)+' | صور على الهاتف: '+plan.records.length;
  if(!confirm((r.testOnly?'تنبيه: بيانات اختبار وهمية فقط!\n':'')+'استعادة '+r.readerName+' — دورة '+r.cycleCode+'؟\nتمت القراءة: '+plan.done+'\nالمتبقي: '+(plan.customers.length-plan.done)+'\nآخر تسليم معتمد: '+new Date(r.acceptedThrough).toLocaleString('ar-EG')+'\nاعتمد الملف فقط إذا كان صادرًا من الإدارة.')){out.textContent='تم إلغاء الاستعادة دون تغيير البيانات.';return}
  await recoveryCommit(plan);applied=true;
  accessRenderSetup();renderRows();renderTransactions();stats();accessReceiptStats();
  out.textContent='تمت الاستعادة بنجاح؛ '+plan.done+' في سجل المعاملات، '+(plan.customers.length-plan.done)+' متبقٍ. أعد اعتماد حدود المناطق إن لم تكن موجودة.';
  alert(out.textContent);
 }catch(e){out.textContent=applied?'تم حفظ الاستعادة بنجاح، لكن تعذر تحديث الشاشة. أعد فتح التطبيق ولا تستورد الملف مرة أخرى.':'لم تتم الاستعادة: '+(e.message||e);alert(out.textContent)}
 finally{operationBusy=false}
}
