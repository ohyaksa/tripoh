/* V44.1: public offline landing only. Never cache live HTML, tokens, Firebase, or trip data. */
const scope=new URL(self.registration.scope);
const cachePrefix='tripoh-pwa-shell:'+scope.pathname+':';
const cacheName=cachePrefix+'multi-014-offline';
const assets=['offline.html','manifest.webmanifest','icons/tripoh-192.png','icons/tripoh-512.png','icons/tripoh-180.png','icons/tripoh-maskable-512.png','icons/tripoh-invite.jpg','src/offline-view.mjs','src/offline-store.mjs','src/offline-policy.mjs','src/offline-expense-ui.mjs','src/offline-note-ui.mjs','src/offline-queue.mjs','src/travel-expense-data.mjs','src/route-plan.mjs','src/segment-waypoints.mjs','src/segment-service-records.mjs','src/segment-service-summary.mjs','src/segment-services.mjs','src/route-time.mjs','src/multi-destination.mjs','src/expense-fx.mjs','src/guide-notes.mjs','src/core.mjs','src/trip-watch.mjs','src/media-store.mjs','src/independent-cover.mjs','src/ui-icons.mjs','src/money-input.mjs','src/route-cover.mjs','src/cover-catalog.mjs',...Array.from({length:150},(_,i)=>'icons/covers/'+String(i+1).padStart(3,'0')+'.webp')].map(p=>new URL(p,scope).href);
const entry=new Set([scope.href,new URL('index.html',scope).href]);
const receiveUrl=new URL('receive-kakao-share',scope).href;
// Only the exact connection URL is passed in a fragment, never raw shared text or title.
const placeUrl=v=>typeof v==='string'&&v.length<=256&&/^https:\/\/(?:kko\.to\/[A-Za-z0-9_-]{1,128}|place\.map\.kakao\.com\/[0-9]{1,24}|map\.kakao\.com\/link\/map\/[0-9]{1,24})$/.test(v);
async function receiveShare(request){
 const target=new URL('index.html',scope);
 try{
  const type=request.headers.get('content-type')??'';
  if(!type.toLowerCase().startsWith('application/x-www-form-urlencoded'))throw Error('share type');
  const reader=request.body?.getReader();if(!reader)throw Error('share body');const chunks=[];let bytes=0;try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>12288){await reader.cancel();throw Error('share length');}chunks.push(value);}}finally{reader.releaseLock();}
  const body=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}const data=new TextDecoder('utf-8',{fatal:true}).decode(body);
  const params=new URLSearchParams(data);
  const raw=[...params.getAll('url'),...params.getAll('text')];
  if(raw.some(v=>v.length>4096))throw Error('share length');
  const links=[...new Set(raw.flatMap(v=>v.split(/\s+/).filter(placeUrl)))];
  if(links.length!==1)throw Error('share link');
  target.hash='kakao-place='+encodeURIComponent(links[0]);
 }catch{target.hash='kakao-error=1';}
 return Response.redirect(target.href,303);
}
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  try{
   // Bound concurrent requests; wait for every request in a batch before cleanup.
   for(let i=0;i<assets.length;i+=8){
    const results=await Promise.allSettled(assets.slice(i,i+8).map(async url=>{
     const response=await fetch(new Request(url,{cache:'reload',credentials:'omit',redirect:'error'}));
     if(!response.ok||response.type!=='basic')throw Error('offline asset unavailable: '+new URL(url).pathname);
     await cache.put(url,response);
    }));
    if(results.some(r=>r.status==='rejected'))throw Error('offline asset batch unavailable');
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
 if(request.method==='POST'&&request.url===receiveUrl){event.respondWith(receiveShare(request));return;}
 if(request.method!=='GET')return;
 const target=new URL(request.url);target.hash='';
 if(request.mode!=='navigate'){
  // Only versioned public reader assets are eligible for offline subresource loading.
  if(assets.includes(target.href))event.respondWith((async()=>await caches.match(target.href,{cacheName})||fetch(request))());
  return;
 }
 if(!entry.has(target.href))return;
 // Ignore any fragment for route matching; never use it as a cache key or send it upstream.
 // Only the generic public fallback is eligible, not personalized content.
 event.respondWith((async()=>{
  try{
   // Construct a normal same-origin network request: a navigation Request with
   // overridden init is not uniformly supported by browsers.
   const response=await fetch(target.href,{cache:'no-store',credentials:'same-origin',redirect:'follow'});
   if(response.status<500)return response;
   throw Error('server unavailable');
  }catch{
   const cached=await caches.match(assets[0],{cacheName});
   return cached||new Response('TripOh: 인터넷 연결 후 다시 실행하세요.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  }
 })());
});

