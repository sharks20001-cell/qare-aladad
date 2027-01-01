'use strict';
// Evidence is stored as binary files in an append-only IndexedDB store. The
// customer table only stores IDs, never Base64 photos. No browser file picker
// or mock capture fallback is available.
const EVIDENCE_DB='qare_aladad_evidence_v2',EVIDENCE_STORE='captures';
let captureBusy=false,operationBusy=false,galleryLimit=24;
const previewUrls=new WeakMap();
function activeReader(){try{return JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null')?.username||''}catch(_){return ''}}
function evidenceId(){return globalThis.crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(36)).join('-')}
function noReadingAllowed(status){return ['مظلم','متعذر','مرفوع بالشركة','مغلق','مغلق أو مرفوع'].includes(status)}
function identityOf(c){return [c.region||'',c.route||'',c.facility||'',c.serial??c.id].map(String).join('|')}
function evidenceMeta(record){const {blob,thumbnail,...meta}=record;return meta}
function matchesEvidence(c,meta,kind){
 return !!(c&&meta&&!meta.restored&&meta.source==='native-camera'&&meta.kind===kind&&meta.cycleId===cycleId&&meta.customerKey===identityOf(c)&&meta.reader===activeReader()&&(kind!=='meter'||meta.status===(c.meterStatus||'سليم')));
}
function photoReady(c){return !!(c?.original&&c.capture?.id===c.original&&matchesEvidence(c,c.capture,'meter'))}
function violationReady(c){return !!(c?.violationPhoto&&c.violationCapture?.id===c.violationPhoto&&matchesEvidence(c,c.violationCapture,'violation'))}
function evidenceMessage(value){
 const detail=document.getElementById('detailMessage');if(detail)detail.textContent=value;
 const message=document.getElementById('message');if(message)message.textContent=value;
}
function gpsLabel(loc,region=''){return zoneDisplay(loc,region)}
function refreshEvidenceControls(){
 const c=customers[current],locked=!c||!!c.saved||captureBusy||operationBusy;
 const save=document.getElementById('saveDetailBtn'), v=document.getElementById('saveViolationBtn');
 if(save)save.disabled=locked||!photoReady(c);
 if(v)v.disabled=locked||!violationReady(c)||!String(c?.violationDescription||'').trim();
 for(const id of ['captureMeterBtn','captureViolationBtn']){const b=document.getElementById(id);if(b)b.disabled=locked;}
 const label=document.getElementById('captureStatus');
 if(label)label.textContent=captureBusy?'جارٍ التقاط الصورة وتخزينها…':c?.saved?'معاملة محفوظة · '+gpsLabel(c.capture?.location,c.region):photoReady(c)?'✓ تصوير مباشر: '+new Date(c.capture.at).toLocaleString('ar-EG')+' · '+gpsLabel(c.capture.location,c.region):'📷 مطلوب تصوير جديد للحالة المحددة قبل الحفظ.';
}
function openEvidenceDB(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(EVIDENCE_DB,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(EVIDENCE_STORE))req.result.createObjectStore(EVIDENCE_STORE,{keyPath:'id'});if(!req.result.objectStoreNames.contains('state'))req.result.createObjectStore('state')};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('تعذر فتح مخزن الصور'));req.onblocked=()=>reject(new Error('مخزن الصور مشغول'));
 });
}
async function storeEvidence(record){
 const db=await openEvidenceDB();
 try{await new Promise((resolve,reject)=>{
  const tx=db.transaction(EVIDENCE_STORE,'readwrite');
  tx.objectStore(EVIDENCE_STORE).add(record); // Never overwrite a capture.
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('تعذر حفظ الصورة'));tx.onabort=()=>reject(tx.error||new Error('تم إلغاء حفظ الصورة'));
 })}finally{db.close()}
}
async function readEvidence(id){
 if(!id||typeof id!=='string')return null;
 const db=await openEvidenceDB();
 try{return await new Promise((resolve,reject)=>{const req=db.transaction(EVIDENCE_STORE,'readonly').objectStore(EVIDENCE_STORE).get(id);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)})}finally{db.close()}
}
async function evidenceIds(){
 const db=await openEvidenceDB();
 try{return await new Promise((resolve,reject)=>{const req=db.transaction(EVIDENCE_STORE,'readonly').objectStore(EVIDENCE_STORE).getAllKeys();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}finally{db.close()}
}
function nativePlugins(){
 const cap=window.Capacitor;
 return cap?.isNativePlatform?.()&&cap.getPlatform?.()==='android'?cap.Plugins:null;
}
async function captureLocation(region){
 const state=getZones();
 if(!zoneFor(region,state))return assessRegionLocation(region,null,state);
 const geo=nativePlugins()?.Geolocation;
 if(!geo?.getCurrentPosition)return assessRegionLocation(region,{reason:'الموقع غير مدعوم'},state);
 try{
  // Request a fresh foreground position at the capture, then discard exact
  // point coordinates. Only the area verdict and accuracy enter the record.
  const p=await geo.getCurrentPosition({enableHighAccuracy:true,timeout:12000,maximumAge:0});
  const {latitude,longitude,accuracy}=p.coords;
  const capturedAt=Number(p.timestamp)||Date.now();
  if(notValidLocation(latitude,longitude,accuracy)||Math.abs(Date.now()-capturedAt)>30000)
   return assessRegionLocation(region,{reason:'إحداثيات غير صالحة أو غير حديثة'},state);
  return assessRegionLocation(region,{latitude,longitude,accuracy,at:new Date(capturedAt).toISOString()},state);
 }catch(e){return assessRegionLocation(region,{reason:'الصلاحية غير متاحة أو الإشارة ضعيفة'},state)}
}
function notValidLocation(lat,lon,acc){return !Number.isFinite(lat)||!Number.isFinite(lon)||!Number.isFinite(acc)||Math.abs(lat)>90||Math.abs(lon)>180||acc<0}
function decodePhoto(photo){
 const data=photo?.dataUrl;
 if(typeof data!=='string'||!/^data:image\/(jpeg|png|webp);base64,/i.test(data))throw new Error('لم تستلم المنظومة صورة صالحة من الكاميرا');
 const blob=dataUrlToBlob(data).blob;
 if(!blob.size)throw new Error('الصورة فارغة');
 return blob;
}
function blobImage(blob){return new Promise((resolve,reject)=>{
 const url=URL.createObjectURL(blob),img=new Image();
 img.onload=()=>{URL.revokeObjectURL(url);resolve(img)};
 img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('الصورة غير صالحة للعرض'))};img.src=url;
})}
function canvasBlob(canvas,quality=.9){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('تعذر تجهيز المعاينة')),'image/jpeg',quality))}
async function thumbnailFor(blob){
 const img=await blobImage(blob),scale=Math.min(1,480/Math.max(img.naturalWidth,img.naturalHeight));
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
 return canvasBlob(canvas,.82);
}
async function stampEvidence(record){
 const image=await blobImage(record.blob),scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight)),w=Math.round(image.naturalWidth*scale),h=Math.round(image.naturalHeight*scale);
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,w,h);
 const band=Math.max(85,Math.round(h*.18));ctx.fillStyle='rgba(255,255,255,.92)';ctx.fillRect(0,h-band,w,band);
 ctx.textAlign='right';ctx.fillStyle='#063f70';ctx.font='bold '+Math.max(13,Math.round(w*.026))+'px Tahoma';
 const lines=[record.name+' | اشتراك '+record.facility,'المسار: '+record.route+' · '+record.status,'القارئ: '+record.reader+' · '+new Date(record.at).toLocaleString('ar-EG'),gpsLabel(record.location,record.region)];
 lines.forEach((line,i)=>ctx.fillText(line,w-12,h-band+(i+1)*band/5,w-24));return canvasBlob(canvas,.94);
}
async function captureEvidence(kind){
 if(captureBusy||operationBusy)return false;
 const c=customers[current],reader=activeReader(),camera=nativePlugins()?.Camera;
 if(!c||c.saved||!reader||!accessRequireSetup())return false;
 if(!camera?.getPhoto){evidenceMessage('التصوير المباشر متاح داخل تطبيق Android فقط. لا يُسمح باستيراد الصور.');return false}
 const status=c.meterStatus||'سليم',capturedCycle=cycleId,customerKey=identityOf(c);
 captureBusy=true;refreshEvidenceControls();
 try{
  // CAMERA is explicit: there is no Photos / Prompt source and no file input.
  const photo=await camera.getPhoto({source:'CAMERA',resultType:'dataUrl',quality:100,allowEditing:false,saveToGallery:false,correctOrientation:true,direction:'REAR'});
  const at=new Date().toISOString(),blob=decodePhoto(photo);
  const location=await captureLocation(c.region);
  if(!customers.includes(c)||activeReader()!==reader||cycleId!==capturedCycle||identityOf(c)!==customerKey||(c.meterStatus||'سليم')!==status||c.saved)throw new Error('تغير المشترك أو حالته؛ أعد التصوير');
  const record={id:evidenceId(),source:'native-camera',kind,cycleId:capturedCycle,customerKey,name:c.name,serial:String(c.serial??c.id),facility:c.facility,route:c.route,region:c.region||'',status,reader,at,location,blob,thumbnail:await thumbnailFor(blob)};
  await storeEvidence(record);
  const before={...c};
  if(kind==='meter'){c.original=record.id;c.marked='';c.capture=evidenceMeta(record)}
  else{c.violationPhoto=record.id;c.violationCapture=evidenceMeta(record);c.violationSavedAt=null}
  try{if(!persist())throw new Error('تعذر حفظ البيانات');await flushData()}catch(e){Object.keys(c).forEach(k=>delete c[k]);Object.assign(c,before);persist();throw new Error('لم يثبت حفظ بيانات الصورة على الجهاز')}
  if(customers[current]===c)renderEvidencePreviews(c);
  evidenceMessage('تم حفظ الصورة مباشرة من الكاميرا. '+gpsLabel(location,c.region));
  return true;
 }catch(e){evidenceMessage('لم تكتمل عملية التصوير. أعد المحاولة. '+(e.message||''));return false}
 finally{captureBusy=false;refreshEvidenceControls()}
}
function clearEvidenceUrls(host){
 if(!host)return;for(const el of [host,...host.querySelectorAll('img')]){const url=previewUrls.get(el);if(url){URL.revokeObjectURL(url);previewUrls.delete(el)}}
}
function setEvidenceImage(el,blob){clearEvidenceUrls(el);const url=URL.createObjectURL(blob);previewUrls.set(el,url);el.src=url;}
async function loadEvidenceImage(el,id,thumbnail){
 try{const r=await readEvidence(id);if(!el.isConnected||el.dataset.evidenceId!==id)return;if(!r){if(typeof accessArchivedPhotos==='function'&&Object.prototype.hasOwnProperty.call(accessArchivedPhotos(),id))el.alt='الصورة في أرشيف Access';return}setEvidenceImage(el,thumbnail?(r.thumbnail||r.blob):r.blob)}catch(_){}
}
function renderEvidencePreviews(c){
 for(const [kind,areaId,id] of [['meter','photoArea',c.original],['violation','violationPhotoArea',c.violationPhoto]]){
  const el=document.getElementById(areaId);clearEvidenceUrls(el);
  el.innerHTML='';
  if(id){
   const img=document.createElement('img');img.dataset.evidenceId=id;img.alt=kind==='meter'?'صورة العداد':'صورة المخالفة';
   if(kind==='meter')img.onclick=()=>openViewer(current);el.append(img);loadEvidenceImage(img,id,true);
  }else{
   const msg=document.createElement('div');msg.className='placeholder';msg.textContent=kind==='meter'?'📷 التصوير المباشر إجباري لكل حالة':'📷 التصوير المباشر للمخالفة';el.append(msg);
  }
 }
}
function evidenceExtension(blob){return blob.type==='image/png'?'png':blob.type==='image/webp'?'webp':'jpg'}
async function exportEvidenceBackup(stamp,payload){
 if(!window.JSZip)throw new Error('مكتبة ZIP غير متاحة');
 const zip=new JSZip(),ids=await evidenceIds(),manifest=[];
 for(const id of ids){const record=await readEvidence(id);if(!record?.blob?.size)throw new Error('صورة مفقودة: '+id);const meta=evidenceMeta(record),path='صور/'+id+'.'+evidenceExtension(record.blob);zip.file(path,record.blob,{compression:'STORE'});manifest.push({...meta,path})}
 zip.file('بيانات_الدورات.json',JSON.stringify(payload));zip.file('فهرس_الصور.json',JSON.stringify(manifest));
 const blob=await zip.generateAsync({type:'blob',compression:'STORE'});download('Backup_V2_'+stamp+'.zip','application/zip',blob);
}

// Transactional state storage for large routes and historical audits, avoiding
// WebView localStorage's small quota. Auth storage remains as in version 1.
const stateCache=new Map(),dirtyState=new Set();let stateQueue=Promise.resolve(),stateTimer=null;
const dataStorage={
 getItem(key){return stateCache.has(key)?stateCache.get(key):null},
 setItem(key,value){stateCache.set(key,String(value));dirtyState.add(key);scheduleStateFlush()},
 removeItem(key){stateCache.delete(key);dirtyState.add(key);scheduleStateFlush()}
};
function scheduleStateFlush(){if(stateTimer!==null)return;stateTimer=setTimeout(()=>{stateTimer=null;flushData().catch(e=>{console.error(e);evidenceMessage('تعذر تثبيت البيانات على الجهاز. تحقق من المساحة المتاحة.')})},100)}
function flushData(){
 if(stateTimer!==null){clearTimeout(stateTimer);stateTimer=null}
 const run=async()=>{
  if(!dirtyState.size)return;
  const writes=[...dirtyState].map(k=>[k,stateCache.has(k)?stateCache.get(k):null]);writes.forEach(([k])=>dirtyState.delete(k));
  let db;
  try{
   db=await openEvidenceDB();
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');
    for(const [key,value] of writes){if(value===null)store.delete(key);else store.put(value,key)}
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('تعذر حفظ قاعدة البيانات'));tx.onabort=()=>reject(tx.error||new Error('تم إلغاء الحفظ'));
   });
  }catch(e){writes.forEach(([k])=>dirtyState.add(k));throw e}
  finally{db?.close()}
 };
 const promise=stateQueue.then(run,run);stateQueue=promise.catch(()=>{});return promise;
}
async function initializeEvidenceState(){
 const db=await openEvidenceDB();
 try{
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('state','readonly'),req=tx.objectStore('state').openCursor();
   req.onsuccess=()=>{const c=req.result;if(c){stateCache.set(c.key,c.value);c.continue()}};
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });
 }finally{db.close()}
 currentCycle=dataStorage.getItem('gharbia_meter_current_cycle')||'الدورة الحالية';
 cycleId=dataStorage.getItem('gharbia_meter_cycle_id_v2')||'initial-v2';
}
