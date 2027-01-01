'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:360,height:820},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('http://127.0.0.1:8432/index.html');
  await page.waitForFunction(()=>window.qareReady===true);
  assert.equal(await page.locator('#authPass2').isVisible(),true);
  await page.locator('#authUser').fill('test-manager');await page.locator('#authPass').fill('test-pass-123');await page.locator('#authPass2').fill('different');
  await page.locator('#authSubmit').click();
  await page.waitForFunction(()=>document.getElementById('authError').textContent.includes('غير متطابقتين'));
  await page.locator('#authPass2').fill('test-pass-123');await page.locator('#authSubmit').click();
  await page.waitForFunction(()=>!document.getElementById('mainApp').classList.contains('hidden'));
  await page.evaluate(()=>logout());
  assert.equal(await page.locator('#authPass2').isVisible(),false);
  await page.locator('#authUser').fill('test-manager');await page.locator('#authPass').fill('wrong');await page.locator('#authSubmit').click();
  await page.waitForFunction(()=>document.getElementById('authError').textContent.includes('غير صحيحة'));
  await page.locator('#authPass').fill('test-pass-123');await page.locator('#authSubmit').click();
  await page.waitForFunction(()=>!document.getElementById('mainApp').classList.contains('hidden'));
  await page.reload();await page.waitForFunction(()=>window.qareReady===true);
  assert.equal(await page.locator('#mainApp').isVisible(),true);
  // Keep stable profile fields through the actual IndexedDB cycle and import.
  page.on('dialog',async d=>d.type()==='prompt'?d.accept('منطقة جديدة'):d.accept());
  await page.evaluate(async()=>{
   customers=[{id:1,serial:'10',facility:'000001',route:'123',name:'اختبار',region:'منطقة أولى',last:'100',reading:'',saved:false}];current=0;
   saveCustomerPhone('01001234567');updateFloorData('total','4');updateFloorData('active','2');
   customers[0].saved=true;customers[0].reading='125';persist();await flushData();
  });
  const oldId=await page.evaluate(()=>cycleId);
  await page.evaluate(()=>{void startNewCycle()});
  await page.locator('#cyclePinInput').fill('01105');
  await page.locator('#cyclePinSubmit').click();
  await page.waitForFunction(old=>cycleId!==old&&!operationBusy,oldId);
  await page.evaluate(()=>{adminImportAuthorized=true});
  await page.locator('#importFile').setInputFiles({name:'new.csv',mimeType:'text/csv',buffer:Buffer.from('serial,route,subscription,name\n20,456,000002,محمد')});
  await page.waitForFunction(()=>customers.length===2&&!operationBusy);
  await page.reload();await page.waitForFunction(()=>window.qareReady===true&&customers.length===2);
  const oldCustomer=await page.evaluate(()=>customers.find(c=>c.facility==='000001'));
  assert.equal(oldCustomer.phone,'01001234567');assert.equal(oldCustomer.totalFloors,4);assert.equal(oldCustomer.activeFloors,2);assert.equal(oldCustomer.last,'125');assert.equal(oldCustomer.saved,false);
  assert.deepEqual(errors,[]);
  console.log('PASS: first-run setup, wrong confirmation, login/invalid password, reload session; real IndexedDB phone/floors after cycle + import.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
