const {chromium,webkit}=require('playwright');
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
(async()=>{
 await fs.mkdir('test-results',{recursive:true});
 let failed=false;
 for(const [name,type] of Object.entries({chromium,webkit})){
  const browser=await type.launch({headless:true});
  try{
   const page=await browser.newPage({viewport:{width:1024,height:768},deviceScaleFactor:2});
   const pageErrors=[];
   page.on('pageerror',e=>{pageErrors.push(String(e));console.error(name,'PAGE ERROR',e);});
   page.on('console',m=>{if(m.type()==='error')console.error(name,m.text());});
   await page.goto('http://127.0.0.1:8765/tests/export-v2.html',{waitUntil:'load',timeout:90000});
   await page.locator('#run').click({timeout:90000});
   await page.waitForFunction(()=>document.querySelector('#run').disabled===false,{},{timeout:420000});
   const app=page.frameLocator('#app');
   await app.locator('#closeIntroBtn').evaluate(el=>el.click());
   await app.locator('#sourceInput').fill('@MAIN| Regression root\n@1| Regression branch');
   await app.locator('#buildStructured').evaluate(el=>el.click());
   await page.waitForFunction(()=>(document.querySelector('#app')?.contentWindow?.document?.querySelectorAll('.node').length||0)>=2,{},{timeout:90000});
   const initialNodes=await app.locator('.node').count();
   await app.locator('#uniPanelToggle').evaluate(el=>el.click());
   assert.equal(await app.locator('#uniEditorPanel').evaluate(el=>el.hidden),true,'panel should hide');
   assert.equal(await app.locator('#uniPanelToggle').getAttribute('aria-expanded'),'false','panel toggle state');
   await app.locator('#uniPanelToggle').evaluate(el=>el.click());
   assert.equal(await app.locator('#uniEditorPanel').evaluate(el=>el.hidden),false,'panel should show');
   const line=app.locator('#uniLineStyle');
   const initialLine=await line.inputValue();
   await line.selectOption('dotted');
   assert.equal(await app.locator('body').evaluate(el=>localStorage.getItem('uni_connection_style')),'dotted','line style persistence');
   await line.selectOption(initialLine);
   const initialZoom=await app.locator('#uniZoomLevel').innerText();
   await app.locator('#zoomIn').evaluate(el=>el.click());
   assert.notEqual(await app.locator('#uniZoomLevel').innerText(),initialZoom,'zoom in');
   await app.locator('#zoomOut').evaluate(el=>el.click());
   await app.locator('#exportContainer button').evaluate(el=>el.click());
   await page.waitForFunction(()=>document.querySelector('#app')?.contentWindow?.document?.querySelector('#uniExportV2'));
   await app.locator('#uniExportV2 [data-preview]').evaluate(el=>el.click());
   await page.waitForFunction(()=>{const d=document.querySelector('#app')?.contentWindow?.document;return /elements/.test(d?.querySelector('#uniExportV2 [data-info]')?.textContent||'');});
   assert.equal(await app.locator('.node').count(),initialNodes,'export must not alter editor nodes');
   await app.locator('#uniExportV2 [data-close]').evaluate(el=>el.click());
   const log=await page.locator('#log').innerText();
   console.log(name,log);
   await fs.writeFile('test-results/'+name+'.txt',log);
   await page.screenshot({path:'test-results/'+name+'.png',fullPage:true});
   const files=await page.locator('#files a').evaluateAll(async links=>Promise.all(links.map(async a=>({name:a.download,bytes:Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer()))}))));
   for(const f of files)await fs.writeFile('test-results/'+name+'-'+f.name,Buffer.from(f.bytes));
   assert(!log.includes('FAIL'),log);
   assert.equal((log.match(/PASS /g)||[]).length,6);
   assert.deepEqual(pageErrors,[],name+' uncaught browser errors');
  }catch(e){failed=true;console.error(name,e);}finally{await browser.close();}
 }
 if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
