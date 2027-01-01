'use strict';
// Run with local web server rooted at www, 8432. Tests real WebView-like IndexedDB.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  page.on('dialog',async d=>d.type()==='prompt'?d.accept('01105'):d.accept());
  await page.goto('http://127.0.0.1:8432/index.html');
  await page.waitForFunction(()=>window.qareReady===true&&!!accessDevice());
  await page.evaluate(async()=>{
   localStorage.setItem(AUTH_SETUP_REV_KEY,'3');localStorage.setItem(AUTH_KEY,JSON.stringify([{username:'test-manager',role:'admin'}]));
   openApp('test-manager','admin');
   dataStorage.setItem(ACCESS_PROFILE,JSON.stringify({branchCode:'1',readerCode:'1000',readerName:'إسلام'}));await flushData();
   showScreen('administrator');
  });
  await page.locator('#accessRestoreFile').setInputFiles(path.join(__dirname,'../access/recovery_example_TEST_ONLY.json'));
  await page.waitForFunction(()=>customers.length===3500&&!operationBusy);
  const applied=await page.evaluate(()=>({total:customers.length,done:customers.filter(c=>c.saved).length,remaining:customers.filter(c=>!c.saved).length,device:accessDevice(),previous:customers[0].last,confirmed:Object.keys(accessReceipts()).length,status:document.getElementById('accessRestoreStatus').textContent}));
  assert.equal(applied.total,3500);assert.equal(applied.done,1200);assert.equal(applied.remaining,2300);assert.equal(applied.previous,'100');assert.equal(applied.confirmed,1200);assert.notEqual(applied.device,'old-device');assert.match(applied.status,/بنجاح/);
  await page.reload();
  await page.waitForFunction(()=>window.qareReady===true&&customers.length===3500);
  const persisted=await page.evaluate(()=>({done:customers.filter(c=>c.saved).length,device:accessDevice(),cycle:accessCodes()[cycleId],empty:recoveryEmptyPhone(),confirmed:Object.keys(accessReceipts()).length}));
  assert.deepEqual(persisted,{done:1200,device:applied.device,cycle:'2027-01',empty:false,confirmed:1200});
  await page.evaluate(()=>showScreen('administrator'));
  await page.locator('#accessRestoreFile').setInputFiles(path.join(__dirname,'../access/recovery_example_TEST_ONLY.json'));
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>customers.length),3500);
  assert.equal(await page.evaluate(()=>customers.filter(c=>c.saved).length),1200);
  // Fresh camera gate must reject restored historical photos on returned clients.
  assert.equal(await page.evaluate(()=>matchesEvidence(customers[0],customers[0].capture,'meter')),false);
  console.log('PASS: real IndexedDB atomic restore, reload persistence, overwrite blocked, restored photo cannot satisfy new capture.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
