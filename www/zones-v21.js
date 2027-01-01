'use strict';
// Offline polygons are supplied and approved by the administrator.
// No map service, remote geocoder, background location, or address tracking.
const ZONE_KEY='qare_aladad_offline_zones_v1';
const EARTH_M_PER_DEG=111195;
const ZONE_MAX_ACCURACY=250;
const ZONE_EDGE_MARGIN=25;
const ZONE_MAX_POINTS=20000;
const ZONE_LABELS={
 inside:'داخل النطاق',
 outside:'خارج النطاق — للمراجعة',
 uncertain:'غير مؤكد — للمراجعة',
 unavailable:'الموقع غير متاح — للمراجعة',
 unconfigured:'النطاق غير محدد — للمراجعة',
 legacy:'غير مصنف (إصدار سابق) — للمراجعة'
};
function getZones(){
 try{const result=JSON.parse(dataStorage.getItem(ZONE_KEY)||'null');if(result&&Array.isArray(result.regions)&&Array.isArray(result.history))return result;}catch(_){}
 return {regions:[],history:[]};
}
function zoneFor(region,state=getZones()){
 return state.regions.find(z=>z.region===String(region||'').trim())||null;
}
function isValidPoint(p){return Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<89.9}
function eqPoint(a,b){return a[0]===b[0]&&a[1]===b[1]}
function validateZonePolygons(polygons){
 if(!Array.isArray(polygons)||!polygons.length)throw new Error('لا توجد حدود مضلعة في البيانات.');
 let count=0,minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 const clean=polygons.map(poly=>{
  if(!Array.isArray(poly)||!poly.length)throw new Error('المضلع فارغ.');
  return poly.map(ring=>{
   if(!Array.isArray(ring)||ring.length<3)throw new Error('يلزم ثلاث نقاط مختلفة على الأقل لكل مضلع.');
   const points=[];
   for(const p of ring){
    if(!isValidPoint(p))throw new Error('إحداثيات غير صالحة؛ تأكد من ترتيب خط الطول والعرض.');
    const q=[p[0],p[1]];
    if(!points.length||!eqPoint(q,points[points.length-1]))points.push(q);
    minX=Math.min(minX,q[0]);maxX=Math.max(maxX,q[0]);minY=Math.min(minY,q[1]);maxY=Math.max(maxY,q[1]);
   }
   if(points.length&&!eqPoint(points[0],points[points.length-1]))points.push(points[0].slice());
   count+=points.length;if(count>ZONE_MAX_POINTS)throw new Error('الملف كبير جدًا؛ الحد الأقصى 20 ألف نقطة لكل منطقة.');
   if(new Set(points.slice(0,-1).map(p=>p.join(','))).size<3)throw new Error('المضلع يحتاج ثلاث نقاط مختلفة.');
   let area2=0;const [x0,y0]=points[0];
   for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];area2+=(a[0]-x0)*(b[1]-y0)-(b[0]-x0)*(a[1]-y0)}
   if(Math.abs(area2)<1e-12)throw new Error('الحدود خطية أو غير صالحة.');
   return points;
  });
 });
 if(maxX-minX>5||maxY-minY>5)throw new Error('حدود كبيرة بصورة غير معتادة لمنطقة قراءة واحدة.');
 return clean;
}
function polygonsFromGeoJSON(data){
 const polys=[];
 function walk(obj){
  if(!obj||typeof obj!=='object')throw new Error('ملف GeoJSON غير صالح.');
  switch(obj.type){
   case 'FeatureCollection':if(!Array.isArray(obj.features))throw new Error('ملف GeoJSON غير صالح.');obj.features.forEach(walk);break;
   case 'Feature':walk(obj.geometry);break;
   case 'GeometryCollection':if(!Array.isArray(obj.geometries))throw new Error('ملف GeoJSON غير صالح.');obj.geometries.forEach(walk);break;
   case 'Polygon':polys.push(obj.coordinates);break;
   case 'MultiPolygon':if(!Array.isArray(obj.coordinates))throw new Error('ملف GeoJSON غير صالح.');polys.push(...obj.coordinates);break;
   default:throw new Error('استخدم ملفًا بحدود Polygon أو MultiPolygon فقط، وليس نقاطًا أو طرقًا.');
  }
 }
 walk(data);return validateZonePolygons(polys);
}
function parseZoneInput(value){
 const text=String(value||'').trim();if(!text)throw new Error('أدخل الحدود أو اختر ملف GeoJSON.');
 if(text[0]==='{'||text[0]==='['){try{return polygonsFromGeoJSON(JSON.parse(text))}catch(e){throw new Error(e instanceof SyntaxError?'صيغة GeoJSON غير صحيحة.':e.message)}}
 const parts=text.split(/\n\s*\n/).filter(s=>s.trim());
 // Manual input: latitude, longitude, one point per line; blank line separates
 // disjoint areas/hamlets. GeoJSON uses longitude, latitude and supports holes.
 const polygons=parts.map(part=>[part.trim().split(/\r?\n/).filter(s=>s.trim()).map(line=>{
  const values=line.trim().split(/[,،;\s]+/).map(Number);
  if(values.length!==2||!values.every(Number.isFinite))throw new Error('كل سطر يجب أن يحتوي خط العرض ثم خط الطول، مثل: 30.0000, 31.0000');
  return [values[1],values[0]];
 })]);
 return validateZonePolygons(polygons);
}
function pointInRing(lon,lat,ring){
 let inside=false;
 for(let i=1;i<ring.length;i++){
  const [x1,y1]=ring[i-1],[x2,y2]=ring[i];
  if((y1>lat)!==(y2>lat)&&lon<(x2-x1)*(lat-y1)/(y2-y1)+x1)inside=!inside;
 }
 return inside;
}
function pointInPolygons(lon,lat,polygons){
 return polygons.some(poly=>pointInRing(lon,lat,poly[0])&&!poly.slice(1).some(r=>pointInRing(lon,lat,r)));
}
function distanceToBoundary(lon,lat,polygons){
 // Local metric approximation at the sample latitude; suitable for village-scale
 // polygons. The uncertainty margin covers normal GPS/edge ambiguity.
 const xScale=EARTH_M_PER_DEG*Math.cos(lat*Math.PI/180),yScale=EARTH_M_PER_DEG;
 let best=Infinity;
 for(const poly of polygons)for(const ring of poly)for(let i=1;i<ring.length;i++){
  const ax=(ring[i-1][0]-lon)*xScale,ay=(ring[i-1][1]-lat)*yScale;
  const bx=(ring[i][0]-lon)*xScale,by=(ring[i][1]-lat)*yScale;
  const dx=bx-ax,dy=by-ay,den=dx*dx+dy*dy;
  const t=den?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/den)):0;
  best=Math.min(best,Math.hypot(ax+t*dx,ay+t*dy));
 }
 return best;
}
function evaluateZone(zone,fix){
 const {longitude:lon,latitude:lat,accuracy}=fix;
 if(!Number.isFinite(accuracy)||accuracy<=0||accuracy>ZONE_MAX_ACCURACY)return 'uncertain';
 if(distanceToBoundary(lon,lat,zone.polygons)<=Math.max(ZONE_EDGE_MARGIN,accuracy))return 'uncertain';
 return pointInPolygons(lon,lat,zone.polygons)?'inside':'outside';
}
function assessRegionLocation(region,fix,state=getZones()){
 const assigned=String(region||'').trim(),zone=zoneFor(assigned,state);
 const base={assignedRegion:assigned,detectedRegion:'',zoneRevision:zone?.revision||'',at:fix?.at||new Date().toISOString()};
 if(!zone)return {...base,status:'unconfigured',reason:'لم يعتمد المسؤول نطاقًا لهذه المنطقة'};
 if(!fix||!Number.isFinite(fix.latitude)||!Number.isFinite(fix.longitude)||!Number.isFinite(fix.accuracy)||Math.abs(fix.latitude)>90||Math.abs(fix.longitude)>180||fix.accuracy<0)return {...base,status:'unavailable',reason:fix?.reason||'لم يتم تحديد الموقع'};
 const status=evaluateZone(zone,fix);
 let detectedRegion=status==='inside'?assigned:'';
 if(status==='outside'){
  const matches=state.regions.filter(z=>z.region!==assigned&&evaluateZone(z,fix)==='inside');
  if(matches.length===1)detectedRegion=matches[0].region;
 }
 return {...base,status,detectedRegion,accuracy:Math.round(fix.accuracy),reason:status==='uncertain'?'دقة الإشارة غير كافية أو الموقع قريب من حدود المنطقة':''};
}
function publicZoneResult(loc,region=''){
 // Legacy V2.0 captures already saved before this feature keep their historical
 // records, but raw point coordinates are never shown in the new views/Excel.
 const status=Object.prototype.hasOwnProperty.call(ZONE_LABELS,loc?.status)?loc.status:'legacy';
 return {status,assignedRegion:loc?.assignedRegion||String(region||''),detectedRegion:loc?.detectedRegion||'',accuracy:Number.isFinite(loc?.accuracy)?Math.round(loc.accuracy):null,zoneRevision:loc?.zoneRevision||'',reason:loc?.reason||''};
}
function zoneStatusLabel(loc,region=''){return ZONE_LABELS[publicZoneResult(loc,region).status]}
function zoneDisplay(loc,region=''){
 const r=publicZoneResult(loc,region),name=r.assignedRegion||'منطقة غير محددة';
 if(r.status==='inside')return name+' — داخل النطاق';
 if(r.status==='outside')return name+' — خارج النطاق'+(r.detectedRegion?' (داخل '+r.detectedRegion+')':'')+' · للمراجعة';
 return name+' — '+ZONE_LABELS[r.status];
}
function zoneBadgeClass(loc){return publicZoneResult(loc).status==='inside'?'zone-ok':publicZoneResult(loc).status==='outside'?'zone-out':'zone-check'}
function zoneNeedsReview(loc){return publicZoneResult(loc).status!=='inside'}
// Administrator UI: boundaries are deliberately not guessed. Only one region's
// definition is imported at a time, and a preview is shown before saving.
let pendingZone=null;
function zoneAdminActive(){return !!document.getElementById('administrator')?.classList.contains('active')&&!!activeReader()}
function zoneAdminMessage(text){const e=document.getElementById('zoneAdminMessage');if(e)e.textContent=text}
function zoneRegions(){
 return [...new Set(customers.map(c=>String(c.region||'').trim()).concat(getZones().regions.map(z=>z.region)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
}
function renderZoneAdmin(){
 const select=document.getElementById('zoneRegion');if(!select)return;
 const prev=select.value,names=zoneRegions();
 select.innerHTML='<option value="">اختر المنطقة</option>';
 for(const name of names){const option=document.createElement('option');option.value=name;option.textContent=name+(zoneFor(name)?' ✓':' — غير محدد');select.append(option)}
 select.value=names.includes(prev)?prev:names[0]||'';
 loadZoneEditor();
}
function loadZoneEditor(){
 const region=document.getElementById('zoneRegion').value;
 const input=document.getElementById('zoneInput');const z=zoneFor(region);
 pendingZone=null;input.value=z?JSON.stringify({type:'MultiPolygon',coordinates:z.polygons}):'';
 document.getElementById('zoneSaveBtn').disabled=true;
 document.getElementById('zoneRemoveBtn').disabled=!z;
 drawZonePreview(z?.polygons||null);
 zoneAdminMessage(!region?'استورد كشف العملاء أولًا لتظهر المناطق.':z?'النطاق معتمد بتاريخ '+new Date(z.editedAt).toLocaleDateString('ar-EG'):'هذا النطاق لم يُعتمد بعد؛ قراءة الموقع ستحتاج مراجعة.');
}
function zoneInputChanged(){pendingZone=null;document.getElementById('zoneSaveBtn').disabled=true;zoneAdminMessage('عاين الحدود الجديدة قبل اعتمادها.')}
function drawZonePreview(polygons){
 const canvas=document.getElementById('zonePreview');if(!canvas)return;
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#edf7fc';ctx.fillRect(0,0,w,h);
 if(!polygons?.length){ctx.fillStyle='#607d90';ctx.font='16px sans-serif';ctx.textAlign='center';ctx.fillText('لم يتم تحديد حدود',w/2,h/2);return}
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const poly of polygons)for(const ring of poly)for(const [x,y] of ring){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
 const mid=(minY+maxY)/2,cos=Math.cos(mid*Math.PI/180);
 const sx=Math.max((maxX-minX)*cos,1e-9),sy=Math.max(maxY-minY,1e-9);
 const scale=Math.min((w-36)/sx,(h-36)/sy),ox=(w-sx*scale)/2,oy=(h-sy*scale)/2;
 ctx.lineWidth=2;ctx.strokeStyle='#07598c';ctx.fillStyle='#2aa6d755';
 for(const poly of polygons){
  ctx.beginPath();
  for(const ring of poly){ring.forEach(([lon,lat],i)=>{const x=ox+(lon-minX)*cos*scale,y=oy+(maxY-lat)*scale;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath()}
  ctx.fill('evenodd');ctx.stroke();
 }
 ctx.fillStyle='#174b70';ctx.font='12px sans-serif';ctx.textAlign='right';ctx.fillText('↑ شمال',w-10,16);
}
function previewZone(){
 if(!zoneAdminActive())return false;
 const region=document.getElementById('zoneRegion').value,text=document.getElementById('zoneInput').value;
 try{
  if(!region)throw new Error('اختر المنطقة المستوردة أولًا.');
  const polygons=parseZoneInput(text);pendingZone={region,text,polygons};
  drawZonePreview(polygons);document.getElementById('zoneSaveBtn').disabled=false;
  zoneAdminMessage('معاينة الحدود فقط — '+polygons.length+' نطاق. تأكد أنها تخص '+region+' قبل الاعتماد.');return true;
 }catch(e){pendingZone=null;document.getElementById('zoneSaveBtn').disabled=true;zoneAdminMessage(e.message);return false}
}
async function importZoneFile(input){
 const file=input.files?.[0];input.value='';if(!file||!zoneAdminActive())return;
 const region=document.getElementById('zoneRegion').value;
 if(!region){zoneAdminMessage('اختر المنطقة أولًا.');return}
 if(file.size>3000000){zoneAdminMessage('ملف الحدود كبير جدًا (أقصى حجم 3 ميجابايت).');return}
 try{const text=await file.text();if(!zoneAdminActive()||document.getElementById('zoneRegion').value!==region)return;const polygons=polygonsFromGeoJSON(JSON.parse(text));document.getElementById('zoneInput').value=JSON.stringify({type:'MultiPolygon',coordinates:polygons});previewZone()}catch(e){zoneAdminMessage(e.message||'تعذر قراءة ملف الحدود')}
}
async function saveZone(){
 if(!zoneAdminActive()||captureBusy||operationBusy||!pendingZone)return;
 const region=document.getElementById('zoneRegion').value,text=document.getElementById('zoneInput').value;
 if(region!==pendingZone.region||text!==pendingZone.text)return;
 if(!requireAdminPassword('اعتماد نطاق '+region))return;
 if(!confirm('اعتماد هذه الحدود لمنطقة '+region+'؟ لن تتغير نتائج المعاملات السابقة.'))return;
 const before=dataStorage.getItem(ZONE_KEY),state=getZones();
 const zone={region,polygons:pendingZone.polygons,revision:evidenceId(),editedAt:new Date().toISOString(),editedBy:activeReader()};
 state.regions=state.regions.filter(z=>z.region!==region).concat(zone);
 state.history.push({...zone,action:'approved'});
 operationBusy=true;
 try{dataStorage.setItem(ZONE_KEY,JSON.stringify(state));await flushData();renderZoneAdmin();zoneAdminMessage('تم اعتماد نطاق '+region+' للاستخدام بدون إنترنت.')}
 catch(e){before===null?dataStorage.removeItem(ZONE_KEY):dataStorage.setItem(ZONE_KEY,before);zoneAdminMessage('لم يتم اعتماد النطاق: '+e.message)}
 finally{operationBusy=false}
}
async function removeZone(){
 if(!zoneAdminActive()||captureBusy||operationBusy)return;
 const region=document.getElementById('zoneRegion').value,z=zoneFor(region);if(!z)return;
 if(!requireAdminPassword('إلغاء نطاق '+region)||!confirm('إلغاء النطاق؟ القراءات الجديدة ستُعلّم للمراجعة ولن تتغير القراءات السابقة.'))return;
 const before=dataStorage.getItem(ZONE_KEY),state=getZones();
 state.regions=state.regions.filter(x=>x.region!==region);state.history.push({region,revision:z.revision,action:'removed',editedAt:new Date().toISOString(),editedBy:activeReader()});
 operationBusy=true;
 try{dataStorage.setItem(ZONE_KEY,JSON.stringify(state));await flushData();renderZoneAdmin();zoneAdminMessage('تم إلغاء النطاق.')}
 catch(e){before===null?dataStorage.removeItem(ZONE_KEY):dataStorage.setItem(ZONE_KEY,before);zoneAdminMessage('تعذر إلغاء النطاق.')}
 finally{operationBusy=false}
}
