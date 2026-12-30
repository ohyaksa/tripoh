import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import binary from '@sparticuz/chromium';
const assets=new Set(['/offline-fresh.html','/sw-fresh.mjs','/src/fresh-offline-local.mjs','/src/fresh-offline-ui.mjs','/src/fresh-crypto.mjs','/src/g4-target.mjs','/src/g4-production-pin.mjs']);
const server=createServer((req,res)=>{if(req.url==='/'||req.url==='/index.html'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>TripOh fresh fixture</title>');}else if(assets.has(req.url)){res.setHeader('Content-Type',req.url.endsWith('.html')?'text/html; charset=utf-8':'text/javascript');res.end(readFileSync('.'+req.url));}else{res.statusCode=404;res.end();}});
let browser;
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:await binary.executablePath(),args:[...binary.args,'--disable-background-networking'],headless:true});
 const ctx=await browser.newContext();const page=await ctx.newPage();page.on('pageerror',e=>console.log('PAGE',e.message));await page.goto(origin);
 const out=await page.evaluate(async()=>{
  const m=await import('/src/fresh-offline-local.mjs'),tripId='test',pass='offline-fixture-123',snap={actorUid:'memberuid',role:'member',memberId:'memberid',revision:3,freshEpoch:crypto.randomUUID(),editable:true,tripInfo:{name:'offline fixture',start:'2027-01-01',end:'2027-01-02'},schedules:[{id:'n_one',day:1,time:'09:00',place:'fixture',category:'관광',locator:{kind:'single'},budget:100,memo:'PRIVATE'}],extras:{closure:null}};
  for(const k of ['tripoh-fresh-shell:/:v4','tripoh-pwa-shell:legacy','tripoh-pwa-shell:/:multi-014-offline','tripoh-fresh-shell:/other/:v4'])await caches.open(k);
  await navigator.serviceWorker.register('/sw-fresh.mjs',{type:'module'});await navigator.serviceWorker.ready;
  if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}));
  const names=await caches.keys(),cached=(await (await caches.open('tripoh-fresh-shell:/:v6')).keys()).map(x=>new URL(x.url).pathname).sort();
  const code=await m.saveFreshOfflineView(snap,tripId,pass),input={scheduleId:'n_one',title:'expense PRIVATE',date:'2027-01-01',amount:10};
  await m.queueFreshOfflineExpense(code,pass,input);await m.queueFreshOfflineRecord(code,pass,'record PRIVATE');
  const closed={...snap,extras:{closure:{closed:true}}},closedCode=await m.saveFreshOfflineView(closed,tripId,pass),v=await m.openFreshOfflineView(closedCode,pass);
  let denied=false;try{await m.queueFreshOfflineExpense(closedCode,pass,input);}catch{denied=true;}
  let expenses=0,personal=0;const api={syncExpense:async()=>{expenses++;return {acknowledged:true}},syncPersonal:async()=>{personal++;return {acknowledged:true}}};
  const result=await m.syncFreshOfflineRecords({locator:code,pass,snap:closed,tripId,api});
  let wrongEpoch=false,cancelled=false,calls=0;
  try{await m.syncFreshOfflineRecords({locator:code,pass,snap:{...snap,freshEpoch:crypto.randomUUID()},tripId,api});}catch{wrongEpoch=true;}
  try{await m.syncFreshOfflineRecords({locator:code,pass,snap,tripId,api,isCurrent:()=>++calls<3});}catch{cancelled=true;}
  const db=await new Promise((r,j)=>{const q=indexedDB.open('tripoh-fresh-offline-v3',1);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
  const rows=await new Promise((r,j)=>{const q=db.transaction('drafts').objectStore('drafts').getAll(IDBKeyRange.bound([code,''],[code,'~']));q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});db.close();
  return {names,cached,closedCode,denied,financialOpen:v.financialOpen,target:v.schedules[0].expenseTarget??null,result,expenses,personal,wrongEpoch,cancelled,retained:rows.length,opaque:!JSON.stringify(rows).includes('PRIVATE')};
 });
 assert.deepEqual(out.names.sort(),['tripoh-fresh-shell:/:v6','tripoh-fresh-shell:/other/:v4','tripoh-pwa-shell:legacy'].sort());
 assert.deepEqual(out.cached,['/offline-fresh.html','/src/fresh-crypto.mjs','/src/fresh-offline-local.mjs','/src/fresh-offline-ui.mjs','/src/g4-production-pin.mjs','/src/g4-target.mjs']);
 console.log('PASS R03 scoped SW cache upgrade removes exact old app cache, preserves unrelated caches, six static assets');
 assert.equal(out.financialOpen,false);assert.equal(out.target,null);assert.equal(out.denied,true);
 assert.deepEqual(out.result,{acknowledged:1,replayed:0,blocked:1});assert.equal(out.expenses,0);assert.equal(out.personal,1);assert.ok(out.wrongEpoch&&out.cancelled&&out.opaque);assert.equal(out.retained,2);
 console.log('PASS R04 closed expense blocked, personal record sends, stale epoch/cancel denied, encrypted outbox retained (RPC spy)');
 await ctx.setOffline(true);await page.goto(origin+'/index.html');await page.locator('#offline-code').fill(out.closedCode);await page.locator('#offline-pass').fill('offline-fixture-123');await page.locator('#offline-open').click();await page.getByRole('heading',{name:'offline fixture'}).waitFor();assert.ok(await page.locator('#offline-expense').isHidden());assert.ok(await page.locator('#offline-write').isVisible());
 await page.locator('#offline-lock').click();assert.ok(await page.locator('#offline-write').isHidden());assert.equal(await page.locator('#offline-view').innerText(),'');
 console.log('PASS R05 actual Chromium cold offline launch, closed finance hidden, records accessible, lock clears viewport');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
