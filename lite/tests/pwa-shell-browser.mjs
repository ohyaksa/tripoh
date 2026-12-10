import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root=new URL('../',import.meta.url);
const allowed=new Map([['/lite/index.html','index.html'],['/lite/offline.html','offline.html'],['/lite/sw.mjs','sw.mjs'],['/lite/src/pwa-shell.mjs','src/pwa-shell.mjs'],['/lite/src/offline-policy.mjs','src/offline-policy.mjs'],['/lite/src/offline-store.mjs','src/offline-store.mjs'],['/lite/manifest.webmanifest','manifest.webmanifest'],['/lite/icons/tripoh-192.png','icons/tripoh-192.png'],['/lite/icons/tripoh-512.png','icons/tripoh-512.png']]);
let outage=false;
const server=createServer(async(req,res)=>{
 if(outage){req.socket.destroy();return;}
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/lite/src/ui.mjs'){res.setHeader('Content-Type','text/javascript');res.end('/* fixture: no production connection */');return;}
 if(u.pathname==='/lite/private-data'){res.end('private fixture');return;}
 const path=allowed.get(u.pathname);
 if(!path){res.statusCode=404;res.end('not found');return;}
 try{const mime=path.endsWith('.mjs')?'text/javascript':path.endsWith('.png')?'image/png':path.endsWith('.webmanifest')?'application/manifest+json':'text/html; charset=utf-8';res.setHeader('Content-Type',mime);res.setHeader('Cache-Control','no-store');res.end(await readFile(fileURLToPath(new URL(path,root))));}catch{res.statusCode=404;res.end('not found');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/lite/';
let browser;
try{
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:360,height:700},isMobile:true,hasTouch:true});
 const page=await context.newPage();
 await page.goto(url+'index.html');
 await page.waitForFunction(()=>document.querySelector('#pwaState').textContent.includes('기본 오프라인 화면 준비 완료'));
 assert.match(await page.locator('#pwaState').textContent(),/여행 자료 저장 미지원/);
 await page.evaluate(()=>fetch('./private-data'));
 // Real IndexedDB, fixture data only; no auth or production server calls.
 const saved=await page.evaluate(async()=>{
  const store=await import('./src/offline-store.mjs');
  const now=1700000000000, scope={projectId:'demo-tripoh-lite',kind:'guest',localId:'fixture-user',tripId:'fixture-trip'};
  const data={trip:{name:'가상 여행',token:'never-save-me'},schedules:[{day:1,place:'공항'}],notices:[],photos:[]};
  await store.prepareOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,guestAccepted:true,data});
  return {scope,now};
 });
 // A fresh online page must be able to reopen the DB independently.
 const dbPage=await context.newPage();await dbPage.goto(url+'index.html');
 const result=await dbPage.evaluate(async({scope,now})=>{
  const store=await import('./src/offline-store.mjs');
  const read=await store.readOfflineSnapshot(scope,now+100);
  const wrong=await store.readOfflineSnapshot({...scope,localId:'other'},now+100);
  const rollback=await store.readOfflineSnapshot(scope,now+50);
  const locked=await store.readOfflineSnapshot(scope,now+200);
  return {read,wrong,rollback,locked};
 },saved);
 assert.equal(result.read.payload.trip.name,'가상 여행');
 assert.equal(JSON.stringify(result.read).includes('never-save-me'),false);
 assert.equal(result.wrong.reason,'missing');
 assert.equal(result.rollback.reason,'clock');
 assert.equal(result.locked.reason,'locked');
 await dbPage.close();
 const keys=await page.evaluate(async()=>{const c=await caches.open('tripoh-pwa-shell:/lite/:v44-1');return (await c.keys()).map(x=>new URL(x.url).pathname).sort();});
 assert.deepEqual(keys,['/lite/icons/tripoh-192.png','/lite/icons/tripoh-512.png','/lite/manifest.webmanifest','/lite/offline.html']);
 // Playwright context offline does not reliably disable Service Worker fetches.
 // Simulate a real unreachable origin as well; no offline response is mocked.
 outage=true;
 await context.setOffline(true);
 await page.reload();await page.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 await page.reload();await page.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 assert.equal(await page.evaluate(async()=>{try{await fetch('./private-data');return false;}catch{return true;}}),true);
 await page.close();
 const reopened=await context.newPage();await reopened.goto(url+'index.html');
 await reopened.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 // Also test a fresh tab opening the invite fragment, not merely same-document navigation.
 const invitePage=await context.newPage();await invitePage.goto(url+'index.html#invite=fixture-only');
 await invitePage.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 assert.equal(await invitePage.locator('body').textContent().then(s=>s.includes('fixture-only')),false);
 await invitePage.close();
 outage=false;await context.setOffline(false);await reopened.goto(url+'index.html');
 await reopened.locator('#pwaState').waitFor({state:'attached'});
 await context.close();
 console.log('PASS: PWA public shell offline reload/reopen, no token or private data caching');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
