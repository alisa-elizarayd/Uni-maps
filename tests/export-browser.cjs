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
   page.on('pageerror',e=>console.error(name,'PAGE ERROR',e));
   page.on('console',m=>{if(m.type()==='error')console.error(name,m.text());});
   await page.goto('http://127.0.0.1:8765/tests/export-v2.html',{waitUntil:'load',timeout:90000});
   await page.locator('#run').click({timeout:90000});
   await page.waitForFunction(()=>document.querySelector('#run').disabled===false,{},{timeout:420000});
   const log=await page.locator('#log').innerText();
   console.log(name,log);
   await fs.writeFile('test-results/'+name+'.txt',log);
   await page.screenshot({path:'test-results/'+name+'.png',fullPage:true});
   const files=await page.locator('#files a').evaluateAll(async links=>Promise.all(links.map(async a=>({name:a.download,bytes:Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer()))}))));
   for(const f of files)await fs.writeFile('test-results/'+name+'-'+f.name,Buffer.from(f.bytes));
   assert(!log.includes('FAIL'),log);
   assert.equal((log.match(/PASS /g)||[]).length,6);
  }catch(e){failed=true;console.error(name,e);}finally{await browser.close();}
 }
 if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
