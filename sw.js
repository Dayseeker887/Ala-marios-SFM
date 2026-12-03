const CACHE='ala-marios-public-'+ '__VERSION__';
const FILES=['__FILES__'];
const MEDIA_ORIGIN='__MEDIA_ORIGIN__';
const MEDIA_CACHE=CACHE+'-photos';
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if((key.startsWith('ala-marios-public-')&&key!==CACHE&&key!==MEDIA_CACHE)||key==='ala-marios-v1')await caches.delete(key);
 await self.clients.claim();
})()));
const urls=new Set(FILES.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET')return;
 if(req.destination==='image'&&url.origin===MEDIA_ORIGIN&&url.pathname.startsWith('/storage/v1/object/public/restaurant-media/')){
   event.respondWith((async()=>{
     const cache=await caches.open(MEDIA_CACHE),hit=await cache.match(req);
     if(hit)return hit;
     const response=await fetch(req);
     if(response.ok||response.type==='opaque'){
       try{
         const keys=await cache.keys();
         if(keys.length>=80)await cache.delete(keys[0]);
         await cache.put(req,response.clone());
       }catch{/* The image still displays when the browser has exhausted its storage quota. */}
     }
     return response;
   })());return;
 }
 if(url.origin!==self.location.origin)return;
 if(req.mode==='navigate'&&['./','index.html'].some(p=>new URL(p,self.registration.scope).pathname===new URL(req.url).pathname)){
   event.respondWith(caches.open(CACHE).then(c=>c.match(new URL('index.html',self.registration.scope).href)).then(hit=>hit||fetch(req)));return
 }
 if(urls.has(req.url))event.respondWith(caches.open(CACHE).then(c=>c.match(req)).then(hit=>hit||fetch(req)));
});
