import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root=new URL('../',import.meta.url);
const allowed=new Map([['/lite/index.html','index.html'],['/lite/offline.html','offline.html'],['/lite/sw.mjs','sw.mjs'],['/lite/src/pwa-shell.mjs','src/pwa-shell.mjs'],['/lite/manifest.webmanifest','manifest.webmanifest'],['/lite/icons/tripoh-192.png','icons/tripoh-192.png'],['/lite/icons/tripoh-512.png','icons/tripoh-512.png']]);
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
 const reopened=await context.newPage();await reopened.goto(url+'index.html#invite=fixture-only');
 await reopened.getByRole('heading',{name:'인터넷 연결을 확인하세요'}).waitFor();
 assert.equal(await reopened.locator('body').textContent().then(s=>s.includes('fixture-only')),false);
 outage=false;await context.setOffline(false);await reopened.goto(url+'index.html');
 await reopened.locator('#pwaState').waitFor({state:'attached'});
 await context.close();
 console.log('PASS: PWA public shell offline reload/reopen, no token or private data caching');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
