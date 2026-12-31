const {chromium,webkit}=require('playwright');
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:8765/';
const result=(name,file)=>'test-results/'+name+'-'+file;
const source=[
 '@MAIN| Фонетика',
 '@1| <b>English</b>',
 '@1.1| /ə ʃ ʒ ɪ/',
 '@1.2| <i>Vowels</i>',
 '@NOTE:1.2| Строка первая\\nСтрока вторая\\n'+('Проверка длинного текста. '.repeat(9))+'Конец',
 '@2| <u>Гласные</u>',
 '@2.1| <b><i>Vokale</i></b>',
 '@COLLAPSE:1'
].join('\n');

async function fixtures(page,name){
 await page.goto(base+'tests/export-v2.html');
 await page.locator('#run').click();
 await page.waitForFunction(()=>!document.querySelector('#run').disabled,null,{timeout:420000});
 const log=await page.locator('#log').innerText();
 console.log(name,log);
 await fs.writeFile(result(name,'fixtures.txt'),log);
 // Transfer blobs as base64 instead of hundreds of thousands of JS numbers.
 const files=await page.locator('#files a').evaluateAll(async links=>Promise.all(links.map(async a=>{
  const blob=await (await fetch(a.href)).blob();
  const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(blob);});
  return {name:a.download,data:data.split(',')[1]};
 })));
 for(const f of files)await fs.writeFile(result(name,f.name),Buffer.from(f.data,'base64'));
 assert(!log.includes('FAIL'),log);
 assert.equal((log.match(/PASS /g)||[]).length,7);
}

async function makeFile(page,format,shot){
 const modal=page.locator('#uniExportV2');
 await modal.locator('[data-format="'+format+'"]').click();
 const submit=modal.locator('[data-export]');
 await page.waitForFunction(()=>document.querySelector('[data-export]:enabled,.ex-error'));
 const status=await modal.locator('[data-info]').innerText();
 assert(await submit.isEnabled(),status);
 if(shot)await page.screenshot({path:shot});
 await submit.click();
 await page.waitForFunction(()=>document.querySelector('#uniExportDownload,.ex-error'));
 assert(await page.locator('#uniExportDownload').count(),await modal.locator('[data-info]').innerText());
 return status;
}
async function download(page,name,format,tag){
 const status=await makeFile(page,format,tag&&result(name,tag+'.png'));
 const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#uniExportDownload').click()]);
 const suffix=format.toLowerCase(),path=result(name,'editor.'+suffix);
 assert(file.suggestedFilename().endsWith('.'+suffix));
 await file.saveAs(path);
 const data=await fs.readFile(path);
 if(format==='PDF')assert.equal(data.toString('ascii',0,4),'%PDF');
 if(format==='PNG')assert.equal(data.toString('ascii',1,4),'PNG');
 if(format==='SVG')assert(data.toString().includes('Фонетика'));
 console.log(name,'PASS download',format,data.length,status);
 await page.locator('#uniExportClose').click();
}
async function editor(page,name){
 await page.goto(base);
 await page.locator('#uniIntroX').click();
 const nodes=page.locator('#nodesLayer .node');
 assert.equal(await nodes.count(),11,'first map');
 await page.screenshot({path:result(name,'first-open.png')});
 const panel=page.locator('#uniPanelToggle');
 for(const expanded of [false,true]){
  await panel.click();
  assert.equal(await panel.getAttribute('aria-expanded'),String(expanded));
  assert.equal(await page.locator('#uniEditorPanel').isVisible(),expanded);
 }
 await page.locator('#sourceInput').fill(source);
 await page.locator('#buildStructured').click();
 assert.equal(await nodes.count(),4,'collapsed import');
 await page.locator('#uniViewExpandAll').click();
 assert.equal(await nodes.count(),7,'expand imported notes');
 for(const layout of ['radial','clusters','outline','tree']){
  await page.locator('#uniViewLayout').selectOption(layout);
  assert.equal(await nodes.count(),7);
 }
 for(const style of ['original','straight','smooth','orthogonal','rounded','dotted']){
  await page.locator('#uniLineStyle').selectOption(style);
  assert.equal(await page.evaluate(()=>localStorage.getItem('uni_connection_style')),style);
  assert.equal(await page.locator('#edges path').count(),6);
 }
 const zoom=await page.locator('#uniZoomLevel').innerText();
 await page.locator('#zoomIn').click();
 assert.notEqual(await page.locator('#uniZoomLevel').innerText(),zoom);
 await page.locator('#zoomOut').click();
 await page.locator('#uniViewFit').click();
 await page.reload();
 assert.equal(await page.locator('#sourceInput').inputValue(),source);
 assert.equal(await page.locator('#uniLineStyle').inputValue(),'dotted');
 assert.equal(await nodes.count(),7);
 await page.screenshot({path:result(name,'map.png')});
 const saved=()=>page.evaluate(()=>localStorage.getItem('uni_map_autosave'));
 const before=await saved();
 await page.locator('#exportContainer button').click();
 await download(page,name,'PDF','pdf-sheet');
 await download(page,name,'PNG','png-sheet');
 await download(page,name,'SVG');
 const modal=page.locator('#uniExportV2');
 await modal.locator('[name=scope]').selectOption('branch');
 await modal.locator('.ex-error').waitFor();
 await modal.locator('[name=scope]').selectOption('view');
 await modal.locator('[data-export]:enabled').waitFor();
 await page.keyboard.press('Escape');
 assert.equal(await modal.count(),0);
 assert.equal(await nodes.count(),7);
 assert.equal(await saved(),before,'export must not mutate autosave');
  const [json]=await Promise.all([page.waitForEvent('download'),page.locator('#saveJsonBtn').click()]);
 const data=await fs.readFile(await json.path());
 assert.deepEqual(JSON.parse(data).nodes,JSON.parse(before).nodes);
 await page.locator('#clearMap').click();
 assert.equal(await nodes.count(),0);
 await page.reload();
 assert.equal(await nodes.count(),0,'empty map must stay empty');
 await page.locator('#hiddenFileInput').setInputFiles({name:'map.json',mimeType:'application/json',buffer:data});
 await nodes.first().waitFor();
 assert.deepEqual(JSON.parse(await saved()).nodes,JSON.parse(before).nodes);
 await page.locator('#nodesLayer .node-label').filter({hasText:'English'}).click();
 await page.locator('#uniViewFocus').click();
 assert.equal(await nodes.count(),4);
 await page.locator('#uniViewOverview').click();
 assert.equal(await nodes.count(),7);
 await page.locator('#uniViewNotes').selectOption('hidden');
 assert.equal(await nodes.count(),6);
 await page.locator('#uniViewNotes').selectOption('all');
 assert.equal(await nodes.count(),7);
 console.log(name,'PASS JSON round trip, clear, empty autosave, focus, overview, note visibility');
 console.log(name,'PASS editor onboarding, import, fold, 4 layouts, 6 line styles, hide/show, zoom, restore, scopes, unchanged autosave');
}
async function tablet(page,name){
 await page.goto(base);
 await page.locator('#uniIntroX').tap();
 await page.locator('#uniPanelToggle').tap();
 await page.locator('#exportContainer button').tap();
 const modal=page.locator('#uniExportV2');
 await modal.locator('details summary').tap();
 await modal.locator('[name=bg]').selectOption('transparent');
 await modal.locator('[name=scope]').selectOption('branch');
 const status=await makeFile(page,'PNG',result(name,'tablet.png'));
 const bytes=await page.locator('#uniExportDownload').evaluate(async a=>{
  const b=await (await fetch(a.href)).blob();
  return await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=no;reader.readAsDataURL(b);});
 });
 const data=Buffer.from(bytes,'base64');
 assert.equal(data.toString('ascii',1,4),'PNG');
 assert(data.readUInt32BE(16)<=4096&&data.readUInt32BE(20)<=4096);
 assert(data.readUInt32BE(16)*data.readUInt32BE(20)<=10000000);
 await fs.writeFile(result(name,'transparent.png'),data);
 await page.locator('#uniExportClose').tap();
 await modal.locator('[data-close]').tap();
 console.log(name,'PASS tablet viewport 820x1180, transparent PNG, branch, Apple limit',status);
}
async function mobile(page,name){
 // This checks the Web Share call with a mock, not an actual iOS share sheet.
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'canShare',{value:data=>data.files[0] instanceof File});
  Object.defineProperty(navigator,'share',{value:async data=>{
   const f=data.files[0];window.shared=[f.name,f.type,f.size,navigator.userActivation?.isActive];
  }});
 });
 await page.goto(base);
 await page.locator('#uniIntroX').tap();
 assert(!await page.locator('#uniEditorPanel').isVisible());
 await page.locator('#uniPanelToggle').tap();
 assert(await page.locator('#uniEditorPanel').isVisible());
 await page.locator('#uniPanelToggle').tap();
 await page.locator('#exportContainer button').tap();
 const modal=page.locator('#uniExportV2');
 await modal.locator('[data-format="PNG"]').tap();
 await modal.locator('[name=quality]').selectOption('custom');
 await modal.locator('[name=ratio]').fill('8');
 await modal.locator('.ex-error').waitFor();
 assert(await modal.locator('[data-export]').isDisabled());
 await modal.locator('[name=quality]').selectOption('auto');
 const status=await makeFile(page,'PNG',result(name,'phone.png'));
 await page.screenshot({path:result(name,'save.png')});
 await page.locator('#uniExportShare').tap();
 const shared=await page.evaluate(()=>window.shared);
 assert(shared?.[0].endsWith('.png')&&shared[1]==='image/png'&&shared[2]>500&&shared[3]!==false,JSON.stringify(shared));
 await page.locator('#uniExportClose').tap();
 await modal.locator('[data-close]').tap();
 console.log(name,'PASS touch 390x844, mobile limit, auto, Web Share mock',shared,status);
 if(await page.evaluate(()=>'serviceWorker' in navigator)){
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  const shell=await page.evaluate(async()=>{
    const names=(await caches.keys()).filter(k=>k.startsWith('uni-maps-pwa-'));
    const cache=await caches.open(names[0]);
    return (await cache.keys()).map(r=>new URL(r.url).pathname);
  });
  for(const file of ['index.html','export.css','export-engine-v2.js','vendor/uni.css','vendor/noto-sans.js','vendor/jspdf.umd.min.js','icons/uni-icon-1024-v3.png'])assert(shell.includes('/'+file),file);
  await page.context().setOffline(true);
  await page.reload();
  await page.locator('#exportContainer button').tap();
  await makeFile(page,'PDF',result(name,'offline.png'));
  console.log(name,'PASS service worker offline reload and PDF');
 }else throw Error('Service worker API unavailable in this automation context');
}

(async()=>{
 await fs.mkdir('test-results',{recursive:true});
 let failed=false;
 for(const [name,type] of Object.entries({chromium,webkit})){
  const browser=await type.launch({headless:true});
  for(const test of [fixtures,editor,mobile,tablet]){
   const page=await browser.newPage(test===tablet?{viewport:{width:820,height:1180},isMobile:true,hasTouch:true,
    userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'}:test===mobile?{viewport:{width:390,height:844},hasTouch:true,isMobile:true,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'}:
    {viewport:{width:1280,height:850},deviceScaleFactor:1});
   page.setDefaultTimeout(25000);
   const pageErrors=[];
   page.on('pageerror',e=>{pageErrors.push(String(e));console.error(name,'PAGE ERROR',e);});
   page.on('console',m=>{if(m.type()==='error')console.error(name,m.text().slice(0,200));});
   try{
    await test(page,name);
    assert.deepEqual(pageErrors,[],name+' uncaught browser errors');
   }catch(e){
    failed=true;
    console.error(name,test.name,e);
    await page.screenshot({path:result(name,test.name+'-error.png')}).catch(()=>{});
   }finally{await page.close();}
  }
  await browser.close();
 }
 if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
