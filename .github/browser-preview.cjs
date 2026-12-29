const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base='http://127.0.0.1:4173/';
fs.mkdirSync('preview',{recursive:true});
async function noOverflow(page,label){
  const dims=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
  assert.ok(dims.scroll<=dims.client+1 && dims.body<=dims.client+1,label+' overflows: '+JSON.stringify(dims));
}
async function text(page,selector,value){
  await page.waitForFunction(([s,v])=>document.querySelector(s)?.textContent.trim()===v,[selector,value]);
}
async function screenshot(page,name){await page.screenshot({path:'preview/'+name+'.png',fullPage:true,animations:'disabled'});}
async function offline(ctx){await ctx.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());}
async function submit(page,value,keyboard=false){
  await page.locator('#guess-input').fill(value);
  if(keyboard) await page.locator('#guess-input').press('Enter');
  else await page.locator('#submit-btn').click();
}
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
   const ctx=await browser.newContext({colorScheme:'dark',reducedMotion:'reduce'});
   await offline(ctx);
   await ctx.addInitScript(()=>{Math.random=()=>.499;});
   const page=await ctx.newPage();
   for(const width of [320,390,1280]){
     await page.setViewportSize({width,height:width<=390?844:900});
     await page.goto(base,{waitUntil:'domcontentloaded'});
     await noOverflow(page,'game '+width);
     if(width!==320)await text(page,'#best-score','3');
     for(const value of ['1.5','1e2','','0','1001','abc']){
       await submit(page,value);
       await text(page,'#attempts','0');
       assert.match(await page.locator('#hint-container').innerText(),/whole number/);
     }
     await submit(page,'250',true);await text(page,'#attempts','1');await text(page,'#range-label','251–1000');
     await submit(page,'250');await text(page,'#attempts','1');assert.match(await page.locator('#hint-container').innerText(),/already tried/);
     await submit(page,'750');await text(page,'#attempts','2');await text(page,'#range-label','251–749');
     await noOverflow(page,'active game '+width);
     if(width===390)await screenshot(page,'mobile');
     if(width===1280)await screenshot(page,'desktop');
     await submit(page,'500',true);await text(page,'#attempts','3');await text(page,'#best-score','3');
     assert.equal(await page.locator('#guess-input').isDisabled(),true);
     assert.equal(await page.locator('#submit-btn').isDisabled(),true);
     await page.locator('#guess-form').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
     await text(page,'#attempts','3');
     assert.equal(await page.evaluate(()=>localStorage.getItem('bestScore')),'3');
     if(width===1280)await screenshot(page,'win');
     await page.locator('#reset-btn').click();await text(page,'#attempts','0');await text(page,'#range-label','1–1000');await text(page,'#best-score','3');
     assert.equal(await page.locator('#guess-input').isEnabled(),true);
     assert.equal(await page.locator('#submit-btn').isEnabled(),true);
     assert.equal(await page.evaluate(()=>document.activeElement.id),'guess-input');
   }
   const blocked=await browser.newContext({reducedMotion:'reduce'});await offline(blocked);
   await blocked.addInitScript(()=>{
     Math.random=()=>0;
     for(const name of ['getItem','setItem']){
       const original=Storage.prototype[name];
       Storage.prototype[name]=function(key,...args){if(key==='bestScore')throw new Error('Simulated blocked storage');return original.call(this,key,...args)};
     }
   });
   const b=await blocked.newPage();await b.goto(base,{waitUntil:'domcontentloaded'});
   await submit(b,'1',true);await text(b,'#attempts','1');await text(b,'#best-score','1');
   await b.locator('#reset-btn').click();await text(b,'#best-score','1');await text(b,'#attempts','0');
   const boundary=await browser.newContext();await offline(boundary);
   await boundary.addInitScript(()=>{Math.random=()=>.99999;});
   const max=await boundary.newPage();await max.goto(base,{waitUntil:'domcontentloaded'});
   await submit(max,'1000',true);await text(max,'#attempts','1');assert.equal(await max.locator('#submit-btn').isDisabled(),true);
   console.log('PASS: 320/390/1280 layouts, invalid/duplicate guesses, bounds, Enter, win/locked state, reset, persistent best and blocked storage fallback');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
