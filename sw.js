const PREFIX='jacaspamnet-launcher-'+self.registration.scope+'-';
const CACHE=PREFIX+'1.0.0';
const FILES=['./','./index.html','./app.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 const req=event.request; if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return;
 const allowed=FILES.map(f=>new URL(f,self.registration.scope).href);
 if(req.mode!=='navigate'&&!allowed.includes(req.url))return;
 event.respondWith(fetch(req).catch(()=>caches.open(CACHE).then(cache=>req.mode==='navigate'?cache.match('./index.html'):cache.match(req)).then(res=>res||Response.error())));
});
