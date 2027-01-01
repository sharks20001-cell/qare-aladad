/* Run against www/ served at localhost:8432. No native Android device required. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const width of [320,360,393,412,600]){
   const page=await browser.newPage({viewport:{width,height:852},isMobile:true,hasTouch:true});
   await page.goto('http://127.0.0.1:8432/index.html');
   await page.waitForFunction(()=>typeof dataStorage!=='undefined'&&typeof openApp==='function');
   await page.evaluate(()=>{
    sessionStorage.setItem(SESSION_KEY,JSON.stringify({username:'test-manager',role:'admin'}));
    openApp('test-manager','admin');
    customers=Array.from({length:25},(_,i)=>({id:i+1,serial:String((i+1)*10),name:'محمد أحمد عبد الرحمن محمود الطويل',facility:'12345678901',route:'001',region:'اختبار',last:'10',reading:'',saved:false}));
    renderRows();showScreen('customers');
   });
   await page.waitForTimeout(500);
   const layout=await page.evaluate(()=>{
    const box=document.querySelector('#customers .tablewrap'), row=document.querySelector('#customerRows tr');
    const cells=[...row.cells],controls=[...row.querySelectorAll('input,button')];
    return {viewport:innerWidth,doc:document.documentElement.scrollWidth,box:box.clientWidth,scroll:box.scrollWidth,
     cells:cells.map(c=>Math.round(c.getBoundingClientRect().width)),overflow:controls.some(c=>{
       const a=c.getBoundingClientRect(),b=c.closest('td').getBoundingClientRect();return a.left<b.left-.5||a.right>b.right+.5;
     }),visible:document.querySelectorAll('#customerRows tr').length};
   });
   assert.equal(layout.overflow,false,JSON.stringify(layout));assert.ok(layout.doc<=layout.viewport+1,JSON.stringify(layout));
   assert.ok(layout.cells[4]>=130 && layout.cells[5]>=80,JSON.stringify(layout));
   if(width<=412)assert.ok(layout.scroll>layout.box);
   assert.equal(layout.visible,20);
   await page.locator('#customerRows tr').first().locator('.reading').fill('12345');
   await page.locator('#customerRows tr').first().locator('.reading').blur();
   assert.equal(await page.evaluate(()=>customers[0].reading),'12345');
   await page.locator('#customerRows tr').first().locator('.selectbox').check();
   assert.equal(await page.evaluate(()=>selectedCustomerIds.has('1')),true);
   if(width===360)await page.screenshot({path:'/tmp/customer-layout-360.png',fullPage:true});
   await page.locator('#customerRows tr').first().locator('.cam').click();
   assert.equal(await page.locator('#detail').evaluate(el=>el.classList.contains('active')),true);
   console.log('PASS '+width+'px: '+JSON.stringify(layout));
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
