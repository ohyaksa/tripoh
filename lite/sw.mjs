/* V44.1: public offline landing only. Never cache live HTML, tokens, Firebase, or trip data. */
const scope=new URL(self.registration.scope);
const cachePrefix='tripoh-pwa-shell:'+scope.pathname+':';
const cacheName=cachePrefix+'v44-1';
const assets=['offline.html','manifest.webmanifest','icons/tripoh-192.png','icons/tripoh-512.png'].map(p=>new URL(p,scope).href);
const entry=new Set([scope.href,new URL('index.html',scope).href]);
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  try{
   for(const url of assets){
    const response=await fetch(new Request(url,{cache:'reload',credentials:'omit',redirect:'error'}));
    if(!response.ok||response.type!=='basic')throw Error('offline asset unavailable');
    await cache.put(url,response);
   }
  }catch(error){await caches.delete(cacheName);throw error;}
 })());
});
// No skipWaiting: an update waits until old clients leave.
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(cachePrefix)&&key!==cacheName)await caches.delete(key);
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||request.mode!=='navigate'||!entry.has(request.url))return;
 // URL fragments are not visible to workers. Return only generic public fallback,
 // never personalized content, even when the original URL carries a fragment.
 event.respondWith((async()=>{
  try{return await fetch(request,{cache:'no-store'});}
  catch{
   const cached=await caches.match(assets[0],{cacheName});
   return cached||new Response('TripOh: 인터넷 연결 후 다시 실행하세요.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  }
 })());
});
