import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const binary=(await import('@sparticuz/chromium').catch(()=>null))?.default;
const pin={origin:'https://ai-tripoh.github.io',scope:'/lite/',databaseId:'(default)',generation:'g4-'+'a'.repeat(32),firebase:{projectId:'tripoh-g4-fixture',authDomain:'tripoh-g4-fixture.firebaseapp.com',apiKey:'AIza'+'x'.repeat(35),appId:'1:123456:web:abcdef'}};
const allowed=new Set(['offline-fresh.html','sw-fresh.mjs','src/fresh-offline-local.mjs','src/fresh-offline-ui.mjs','src/fresh-crypto.mjs','src/g4-target.mjs']);
let promoted=false,outage=false,browser;
const server=createServer((req,res)=>{
 if(outage){req.socket.destroy();return;}
 const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname.replace(/^\/lite\//,'');
 if(path===''||path==='index.html'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>TripOh fixture</title>');return}
 res.setHeader('Content-Type',path.endsWith('.html')?'text/html':'text/javascript');
 if(path==='src/g4-production-pin.mjs'){res.end('export const productionPin='+JSON.stringify(promoted?pin:null));return;}
 if(path==='sw.mjs'){res.end("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));");return;}
 if(allowed.has(path)){res.end(readFileSync(path));return;}res.statusCode=404;res.end();
});
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port+'/lite/';
 browser=await chromium.launch({...(binary?{executablePath:await binary.executablePath()}:{}),args:[...(binary?.args??[]),'--disable-background-networking'],headless:true});
 const ctx=await browser.newContext();await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());const page=await ctx.newPage();
 await page.goto(base);
 const old=await page.evaluate(async()=>{
  const m=await import('./src/fresh-offline-local.mjs'),snap={actorUid:'existing',role:'master',revision:0,freshEpoch:crypto.randomUUID(),editable:true,tripInfo:{name:'OLD TEST',start:'2027-01-01',end:'2027-01-02'},schedules:[],extras:{closure:null}};
  const code=await m.saveFreshOfflineView(snap,'oldtrip','fixture-pass-123');await caches.open('tripoh-pwa-shell:/lite/:multi-014-offline');await caches.open('tripoh-pwa-shell:/other/:multi-014-offline');
  await navigator.serviceWorker.register('./sw.mjs');await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}));return code;
 });
 promoted=true;
 await page.evaluate(async()=>{await navigator.serviceWorker.register('./sw-fresh.mjs',{updateViaCache:'none'});if(!navigator.serviceWorker.controller?.scriptURL.endsWith('/sw-fresh.mjs'))await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}));});
 await page.reload();
 const newCode=await page.evaluate(async old=>{
  const m=await import('./src/fresh-offline-local.mjs');
  let rejected=false;try{await m.openFreshOfflineView(old,'fixture-pass-123');}catch{rejected=true;}
  const oldDb=await new Promise((r,j)=>{const q=indexedDB.open('tripoh-fresh-offline-v3',1);q.onsuccess=()=>r(q.result);q.onerror=j;});
  const kept=await new Promise((r,j)=>{const q=oldDb.transaction('snapshots').objectStore('snapshots').get(old);q.onsuccess=()=>r(!!q.result);q.onerror=j;});oldDb.close();
  const snap={actorUid:'existing',role:'master',revision:0,freshEpoch:crypto.randomUUID(),editable:true,tripInfo:{name:'NEW TRIP',start:'2027-01-01',end:'2027-01-02'},schedules:[],extras:{closure:null}};
  const code=await m.saveFreshOfflineView(snap,'newtrip','fixture-pass-123');
  return {code,rejected,kept,keys:await caches.keys(),controller:navigator.serviceWorker.controller?.scriptURL};
 },old);
 assert.ok(newCode.rejected&&newCode.kept);assert.ok(newCode.controller.endsWith('/sw-fresh.mjs'));assert.ok(!newCode.keys.includes('tripoh-pwa-shell:/lite/:multi-014-offline'));assert.ok(newCode.keys.includes('tripoh-pwa-shell:/other/:multi-014-offline'));
 // Simulate origin loss as well as browser offline: older Chromium can still fetch from a service worker.
 outage=true;await ctx.setOffline(true);await page.goto(base+'index.html');try{await page.locator('#offline-code').waitFor({timeout:10000});}catch(e){throw Error('Cold fallback missing: '+await page.title()+' '+(await page.locator('body').innerText()).slice(0,200),{cause:e});}await page.locator('#offline-code').fill(newCode.code);await page.locator('#offline-pass').fill('fixture-pass-123');await page.locator('#offline-open').click();await page.getByRole('heading',{name:'NEW TRIP'}).waitFor({timeout:10000});
 console.log('PASS T07 Chromium exact /lite/ old worker replacement, old test ciphertext preserved but inaccessible, unrelated cache preserved, new partition offline cold launch');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
