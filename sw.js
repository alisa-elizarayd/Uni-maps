const CACHE='uni-maps-pwa-v13-export2';
const LOCAL=['./vendor/uni.css','./export.css','./export-engine-v2.js','./vendor/jspdf.umd.min.js','./vendor/svg2pdf.umd.min.js','./vendor/noto-sans.js','./vendor/noto-sans-bold.js','./vendor/noto-sans-italic.js','./vendor/noto-sans-bolditalic.js','./','./index.html','./manifest.webmanifest','./icon.svg','./uni-touch-v2.png','./manifest.webmanifest?v=3','./icons/uni-icon-32-v3.png','./icons/uni-icon-192-v3.png','./icons/uni-icon-512-v3.png','./icons/uni-icon-1024-v3.png','./icons/uni-icon-180-v3.png'];

// Keep a complete same-origin shell, including editor styles, fonts and export.
// Only activate an update after all of these resources are cached.
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(LOCAL.map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()){
    if(key.startsWith('uni-maps-pwa-')&&key!==CACHE)await caches.delete(key);
  }
  await self.clients.claim();
})()));

self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(req);
    if(cached&&req.mode!=='navigate')return cached;
    try{
      const response=await fetch(req);
      if(response.ok||!cached)return response;
    }catch(error){
      if(!cached&&req.mode!=='navigate')throw error;
    }
    return cached||await cache.match('./index.html')||Response.error();
  })());
});
