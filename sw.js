const CACHE='yatimana-v26';
const CORE_FILES=['./','./index.html','./styles.css','./app.js','./manifest.webmanifest','./icon.svg'];
const IMAGE_FILES=[
 './assets/icon-girl-192.png',
 './assets/icon-girl-512.png',
 './assets/Picsart_26-12-03_21-11-27-462.png'
];
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(CORE_FILES);
 await Promise.allSettled(IMAGE_FILES.map(file=>cache.add(file)));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(key=>key.startsWith('meu-ciclo-')||key.startsWith('yatimana-')).filter(key=>key!==CACHE).map(key=>caches.delete(key)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin)return;
 if(event.request.mode==='navigate'){
  event.respondWith((async()=>{
   try{
    const response=await fetch(event.request);
    const cache=await caches.open(CACHE);
    cache.put('./index.html',response.clone());
    return response;
   }catch(error){return (await caches.match('./index.html'))||Response.error()}
  })());
  return;
 }
 event.respondWith((async()=>{
  const cached=await caches.match(event.request);
  if(cached)return cached;
  try{
   const response=await fetch(event.request);
   if(response.ok){const cache=await caches.open(CACHE);cache.put(event.request,response.clone())}
   return response;
  }catch(error){return cached||Response.error()}
 })());
});
