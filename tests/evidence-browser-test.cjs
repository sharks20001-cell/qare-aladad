/* Run with Node + Playwright and a local HTTP server serving www/ on 8432.
   Native Camera and Geolocation are test doubles; this does not validate an Android device. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:393,height:852}});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('http://127.0.0.1:8432/index.html');
  await page.waitForFunction(()=>window.qareReady===true);
  await page.waitForTimeout(700);
  await page.evaluate(()=>{
   sessionStorage.setItem(SESSION_KEY,JSON.stringify({username:'test-manager',role:'admin'}));
   openApp('test-manager','admin');
   dataStorage.setItem(ACCESS_PROFILE,JSON.stringify({branchCode:'TANTA',readerCode:'R001',readerName:'Test'}));dataStorage.setItem(ACCESS_CYCLES,JSON.stringify({[cycleId]:'2027-01'}));
   customers=[{id:1,serial:'10',name:'TEST A',facility:'123456',route:'001',region:'اختبار',last:'10',reading:'',saved:false},{id:2,serial:'20',name:'TEST B',facility:'123457',route:'001',region:'اختبار',last:'20',reading:'',saved:false}];persist();renderRows();openDetail(0);
   dataStorage.setItem(ZONE_KEY,JSON.stringify({regions:[{region:'اختبار',revision:'test-revision',polygons:[[[[31.11,30.11],[31.14,30.11],[31.14,30.14],[31.11,30.14],[31.11,30.11]]]]}],history:[]}));
   window.testNativeOptions=null;
   window.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',Plugins:{
     Camera:{getPhoto:async opt=>{window.testNativeOptions=opt;const c=document.createElement('canvas');c.width=320;c.height=240;const ctx=c.getContext('2d');ctx.fillStyle='#eabd23';ctx.fillRect(0,0,320,240);ctx.fillStyle='#000';ctx.fillText('TEST CAMERA',30,35);return {dataUrl:c.toDataURL('image/jpeg')}}},
     Geolocation:{getCurrentPosition:async()=>({coords:{latitude:30.12345,longitude:31.12345,accuracy:9},timestamp:Date.now()})}
   }};
  });
  assert.equal(await page.locator('#saveDetailBtn').isDisabled(),true);
  assert.equal(await page.locator('input[type=file][accept*="image"]').count(),0);
  const before=await page.evaluate(async()=>{customers[0].reading='15';await quickSave(0);return customers[0].saved});assert.equal(before,false,'quick save cannot bypass camera');
  for(const status of ['سليم','مظلم','متعذر','مغلق','مرفوع بالشركة']){
   const result=await page.evaluate(async status=>{
    const c=customers[0];current=0;c.saved=false;c.reading=status==='سليم'?'15':'';c.original='';c.capture=null;updateMeterStatus(status);
    if(await finishCustomer(c))throw Error('Saved without evidence '+status);
    const captured=await captureEvidence('meter');
    const saved=await finishCustomer(c);return {captured,saved,id:c.original,location:c.capture?.location?.status,source:window.testNativeOptions?.source};
   },status);
   assert.equal(result.captured,true,status+' capture');assert.equal(result.saved,true,status+' saved');assert.equal(result.location,'inside');assert.equal(result.source,'CAMERA');
  }
  const changed=await page.evaluate(async()=>{const c=customers[1];current=1;updateMeterStatus('مغلق');await captureEvidence('meter');updateMeterStatus('متعذر');return {ready:photoReady(c),saved:await finishCustomer(c)}});assert.deepEqual(changed,{ready:false,saved:false});
  const cancel=await page.evaluate(async()=>{const c=customers[1];c.original='';c.capture=null;window.Capacitor.Plugins.Camera.getPhoto=async()=>{throw Error('cancelled')};return {captured:await captureEvidence('meter'),saved:await finishCustomer(c)}});assert.deepEqual(cancel,{captured:false,saved:false});
  const ret=await page.evaluate(async()=>{const c=customers[0],old=c.original;window.prompt=q=>q.includes('Administrator')?'01105':'تصحيح قراءة';window.confirm=()=>true;await returnCustomer(c.id);return {old,cleared:!c.original,saved:c.saved,originalExists:!!(await readEvidence(old)),audit:getTransactionLog().at(-1)}});
  assert.equal(ret.saved,false);assert.equal(ret.cleared,true);assert.equal(ret.originalExists,true);assert.equal(ret.audit.action,'returned');assert.equal(ret.audit.oldPhotoId,ret.old);
  // Explicitly test browser fallback cannot create an evidence record.
  assert.equal(await page.evaluate(async()=>{window.Capacitor=undefined;current=0;return await captureEvidence('meter')}),false);
  await page.evaluate(async()=>flushData());await page.reload();await page.waitForFunction(()=>window.qareReady===true&&customers.length===2);
  assert.equal(await page.evaluate(async id=>!!(await readEvidence(id)),ret.old),true,'original survived reload');
  assert.equal(await page.evaluate(()=>getTransactionLog().at(-1).action),'returned');
  assert.deepEqual(errors,[]);
  console.log('PASS: all five states, quick-save gate, no gallery input, status change, cancellation, return audit, original persistence, no browser fallback.');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
