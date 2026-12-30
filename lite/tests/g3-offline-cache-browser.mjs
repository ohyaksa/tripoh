import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
// Local regression fixture. No auth network, private user data, or real images.
// Uses actual SW, offline page and modules. Image slots are synthetic response bytes.
const root=new URL('../',import.meta.url);
let server,browser,outage=false;
try{
 server=createServer(async(req,res)=>{try{
  if(outage){req.socket.destroy();return;}
  const p=new URL(req.url,'http://127.0.0.1').pathname.slice(1);
  if(p==='index.html'||p===''){res.setHeader('Content-Type','text/html');res.end('<!doctype html><h1>Local fixture only</h1><script>navigator.serviceWorker.register("./sw.mjs")</script>');return;}
  if(p.startsWith('icons/')){res.setHeader('Content-Type','application/octet-stream');res.end('synthetic asset fixture');return;}
  if(p==='manifest.webmanifest'){res.setHeader('Content-Type','application/manifest+json');res.end('{}');return;}
  if(!/^(?:sw\.mjs|offline\.html|src\/[a-zA-Z0-9_.-]+\.mjs)$/.test(p))throw Error('not allowed');
  res.setHeader('Content-Type',extname(p)==='.mjs'?'text/javascript':'text/html');res.end(await readFile(new URL(p,root)));
 }catch(e){res.statusCode=404;res.end('not found');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const ctx=await browser.newContext(),page=await ctx.newPage(),base='http://127.0.0.1:'+server.address().port;
 const failed=[];page.on('requestfailed',r=>failed.push(r.url().replace(base,'')));
 await page.goto(base+'/index.html');await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
 const cache=await page.evaluate(async()=>{const c=await caches.open('tripoh-pwa-shell:/:multi-014-offline');return (await c.keys()).map(x=>new URL(x.url).pathname)});
 assert.equal(cache.filter(x=>x.startsWith('/icons/covers/')).length,150);
 assert.ok(cache.includes('/src/travel-expense-data.mjs'));assert.ok(!cache.some(x=>/plan-vnext|travel-store\.mjs|firebase|index\.html/.test(x)));
 // Same G3-001 trigger with no snapshot. A functional handler must display status.
 outage=true;await ctx.setOffline(true);await page.goto(base+'/index.html',{waitUntil:'load'});
 const before=await page.locator('#offlineStatus').textContent();await page.locator('#openSaved').click();await page.waitForFunction(()=>document.querySelector('#offlineStatus').textContent.includes('이용 가능한 저장 자료가 없습니다.'));
 const after=await page.locator('#offlineStatus').textContent();
 assert.notEqual(before,after);assert.ok(!failed.some(x=>x.includes('plan-vnext-store.mjs')));
 console.log('G3-B-01 fixed: offline reader handler runs with no selection, no online DB cache');
 // Real IndexedDB fixture prepared online; actual offline reader and queue after a fresh tab.
 outage=false;await ctx.setOffline(false);await page.goto(base+'/index.html');
 await page.evaluate(async()=>{
  const s=await import('/src/offline-store.mjs');const q=await import('/src/offline-queue.mjs');
  const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'g3-fixture-owner',tripId:'g3-fixture-trip'},now=Date.now();
  const g=await s.beginOfflineDeviceSession();
  await s.prepareActiveOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,data:{trip:{name:'G3 offline fixture',scope:'domestic'},schedules:[{id:'s1',day:1,place:'fixture place',budget:1000,budgetCategory:'식비'}],notices:[],photos:[],expenseInput:true,noteInput:true,notes:[]}},g);
  await q.enqueueDraft(scope,{kind:'expense-create',payload:{stage:'travel',cat:'식비',place:'fixture expense',amount:1200,scheduleId:'s1'}},{now,opId:'g3-expense'});
 });
 outage=true;await ctx.setOffline(true);await page.close();
 const cold=await ctx.newPage();await cold.goto(base+'/index.html');await cold.locator('#openSaved').click();await cold.getByRole('heading',{name:'G3 offline fixture',exact:true}).waitFor();
 const result=await cold.evaluate(async()=>{const q=await import('/src/offline-queue.mjs'),scope={projectId:'demo-tripoh-lite',kind:'member',localId:'g3-fixture-owner',tripId:'g3-fixture-trip'};const rows=await q.listDrafts(scope);return {count:rows.length,amount:rows[0].payload.amount,state:rows[0].state,foreign:(await q.listDrafts({...scope,localId:'other-owner'})).length};});
 assert.deepEqual(result,{count:1,amount:1200,state:'queued',foreign:0});
 const invite=await ctx.newPage();await invite.goto(base+'/index.html#invite=fixture-only');await invite.waitForFunction(()=>document.querySelector('#openSaved').disabled);assert.equal(await invite.getByRole('heading',{name:'G3 offline fixture',exact:true}).count(),0);
 console.log('G3-B-02 fixed: real cold-tab snapshot and owner-only outbox retained, invite scope denied');
 await ctx.close();
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));}
