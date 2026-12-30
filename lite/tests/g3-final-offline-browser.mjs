import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import binary from '@sparticuz/chromium';
const allowed=new Set(['/src/fresh-offline-local.mjs','/src/fresh-crypto.mjs']);
const server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>TripOh offline fixture</title>');}else if(allowed.has(req.url)){res.setHeader('Content-Type','text/javascript');res.end(readFileSync('.'+req.url))}else{res.statusCode=404;res.end();}});
let browser;
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/');
 const out=await page.evaluate(async()=>{
   const m=await import('/src/fresh-offline-local.mjs'),tripId='test',pass='test-password-123',snap={actorUid:'master',role:'master',freshEpoch:crypto.randomUUID(),editable:true,tripInfo:{name:'시험',start:'2027-01-01',end:'2027-01-02'},schedules:[{day:1,time:'09:00',place:'일정',category:'관광',memo:'PRIVATE'}]};
   const code=await m.saveFreshOfflineView(snap,tripId,pass),id=await m.queueFreshOfflineRecord(code,pass,'first');
   const db=await new Promise((r,j)=>{const q=indexedDB.open('tripoh-fresh-offline-v3',1);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);});
   const encrypted=await new Promise((r,j)=>{const t=db.transaction('drafts');const q=t.objectStore('drafts').get([code,id]);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);});
   await new Promise((r,j)=>{const t=db.transaction('drafts','readwrite'),st=t.objectStore('drafts');for(let i=0;i<98;i++)st.add(encrypted,[code,'seed_'+i]);t.oncomplete=r;t.onabort=()=>j(t.error);});
   const results=await Promise.allSettled([m.queueFreshOfflineRecord(code,pass,'race1'),m.queueFreshOfflineRecord(code,pass,'race2')]);
   const count=await new Promise((r,j)=>{const t=db.transaction('drafts'),q=t.objectStore('drafts').count(IDBKeyRange.bound([code,''],[code,'~']));q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);});
   let sent=0,wrongDenied=false;try{await m.syncFreshOfflineRecords({locator:code,pass,snap:{...snap,actorUid:'other'},tripId,api:{syncPersonal:()=>{sent++;}}});}catch{wrongDenied=true;}
   const v=await m.openFreshOfflineView(code,pass);
   db.close();return {count,passes:results.filter(x=>x.status==='fulfilled').length,rejections:results.filter(x=>x.status==='rejected').map(x=>x.reason.message),wrongDenied,sent,noPrivate:!JSON.stringify(v).includes('PRIVATE'),opaque:!JSON.stringify(encrypted).includes('first')};
 });
 assert.equal(out.count,100);assert.equal(out.passes,1);assert.match(out.rejections[0],/100건/);assert.ok(out.wrongDenied&&out.sent===0&&out.noPrivate&&out.opaque);
 console.log('PASS F03 concurrent IndexedDB quota atomic, wrong account no RPC, encrypted-only private exclusion');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
