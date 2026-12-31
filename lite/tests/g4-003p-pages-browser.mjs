import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const binary=(await import('@sparticuz/chromium').catch(()=>null))?.default;
const root=resolve(process.env.G4_TEST_ARTIFACT,'web');
let browser,outage=false;const mime={'.html':'text/html;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
 if(outage){req.socket.destroy();return;}
 try{const url=new URL(req.url,'http://127.0.0.1');if(req.method!=='GET'){res.writeHead(405);res.end();return;}let path=decodeURIComponent(url.pathname);if(path.endsWith('/'))path+='index.html';const f=resolve(root,'.'+path);if(!f.startsWith(root+'/'))throw Error('path');res.setHeader('Content-Type',mime[extname(f)]??'text/plain');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}
});
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({...(binary?{executablePath:await binary.executablePath()}:{}),args:[...(binary?.args??[]),'--disable-background-networking'],headless:true});
 const ctx=await browser.newContext();await ctx.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());const page=await ctx.newPage();
 await page.goto(base+'/');await page.waitForURL(base+'/lite/');
 // Production auth purposely refuses loopback. Register the exact staged worker
 // directly to exercise the actual artifact without connecting to Firebase.
 await page.evaluate(async()=>{await navigator.serviceWorker.register('./sw-fresh.mjs');await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}));});
 const state=await page.evaluate(async()=>({worker:navigator.serviceWorker.controller.scriptURL,keys:await caches.keys(),asset:!!await caches.match('./offline-fresh.html')}));
 assert.ok(state.worker.endsWith('/sw-fresh.mjs'));assert.ok(state.asset);assert.ok(state.keys.includes('tripoh-fresh-shell:/lite/:v6'));
 async function share(text,valid){await page.evaluate(text=>{const f=document.createElement('form');f.method='POST';f.action='./receive-kakao-share';const x=document.createElement('input');x.name='text';x.value=text;f.append(x);document.body.append(f);f.submit();},text);await page.waitForURL(u=>u.pathname==='/lite/index.html'&&(valid?u.hash.startsWith('#kakao-place='):u.hash==='#kakao-error=1'),{timeout:15000});}
 await share('https://place.map.kakao.com/123456',true);assert.ok(decodeURIComponent(new URL(page.url()).hash).includes('https://place.map.kakao.com/123456'));
 await share('https://example.invalid/not-allowed personal text',false);
 // Make the fixture origin truly unavailable, including service-worker network fetches.
 outage=true;await ctx.setOffline(true);await page.goto(base+'/lite/index.html');await page.locator('#offline-code').waitFor({timeout:10000});
 console.log('PASS P04B actual staged Chromium root redirect, fresh SW offline cache, exact Kakao POST valid/invalid redirect, offline cold fallback');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
