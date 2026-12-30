// Only explicit static offline shell and its pure crypto/IDB modules. No private HTML or tokens.
const scope=new URL(self.registration.scope),cachePrefix='tripoh-fresh-shell:'+scope.pathname+':',cacheName=cachePrefix+'v6';
const fallback=new URL('offline-fresh.html',scope).href;
const assets=new Set([fallback,...['src/fresh-offline-ui.mjs','src/fresh-offline-local.mjs','src/fresh-crypto.mjs','src/g4-target.mjs','src/g4-production-pin.mjs'].map(p=>new URL(p,scope).href)]);
const entries=new Set([scope.href,new URL('index.html',scope).href]);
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
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(cacheName);for(const path of assets){const r=await fetch(path,{cache:'reload',credentials:'omit',redirect:'error'});if(!r.ok||r.type!=='basic')throw Error('fresh fallback unavailable');await c.put(path,r);}await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if((k.startsWith(cachePrefix)&&k!==cacheName)||k==='tripoh-pwa-shell:'+scope.pathname+':multi-014-offline')await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',e=>{const req=e.request;if(req.method==='POST'&&req.url===receiveUrl){e.respondWith(receiveShare(req));return;}if(req.method!=='GET')return;const url=new URL(req.url);url.hash='';if(assets.has(url.href)&&req.mode!=='navigate'){e.respondWith((async()=>await caches.match(url.href,{cacheName})||fetch(req))());return;}if(req.mode!=='navigate'||!entries.has(url.href))return;e.respondWith((async()=>{try{const r=await fetch(url.href,{cache:'no-store',credentials:'same-origin'});if(r.status<500)return r;throw Error('offline');}catch{return await caches.match(fallback,{cacheName})||new Response('TripOh: 연결 후 다시 실행하세요.',{status:503});}})());});
