// V46.1 isolated real IndexedDB exercise; no Firebase or real-user data.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const server=createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Outbox fixture</title>');return;}
 if(!/^\/src\/[A-Za-z0-9_-]+\.mjs$/.test(u.pathname)){res.statusCode=404;res.end();return;}
 try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL('.'+u.pathname,root)));}catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext(),url='http://127.0.0.1:'+server.address().port+'/';
 const page=await context.newPage();await page.goto(url);
 const result=await page.evaluate(async()=>{
  const q=await import('/src/offline-queue.mjs');
  const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'uid1',tripId:'trip1'};
  const input={kind:'expense-create',payload:{stage:'travel',cat:'식비',place:'fixture',amount:1000,scheduleId:'s1'}};
  const a=await q.enqueueDraft(scope,input,{now:100,opId:'op1'});
  const b=await q.enqueueDraft(scope,input,{now:101,opId:'op1'});
  let changed=false;try{await q.enqueueDraft(scope,{...input,payload:{...input.payload,amount:2000}},{now:102,opId:'op1'});}catch{changed=true;}
  await q.enqueueDraft(scope,{kind:'guide-note-edit',recordId:'krDeparture-dutyfree',baseRev:0,payload:{memo:'fixture',photos:[]}},{now:103,opId:'op2'});
  const outcomes=await Promise.allSettled([q.transitionDraft(scope,'op1','sending',{expectedState:'queued',now:104}),q.transitionDraft(scope,'op1','sending',{expectedState:'queued',now:104})]);
  return {same:a.key===b.key,changed,claims:outcomes.filter(x=>x.status==='fulfilled').length,other:(await q.listDrafts({...scope,localId:'uid2'})).length};
 });
 assert.deepEqual(result,{same:true,changed:true,claims:1,other:0});
 await page.close();
 const reopened=await context.newPage();await reopened.goto(url);
 const final=await reopened.evaluate(async()=>{
  const q=await import('/src/offline-queue.mjs');
  const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'uid1',tripId:'trip1'};
  const initial=await q.listDrafts(scope);
  await q.transitionDraft(scope,'op1','uncertain',{expectedState:'sending',now:105});
  let retry=false,ack=false;
  try{await q.transitionDraft(scope,'op1','sending',{expectedState:'uncertain',now:106});}catch{retry=true;}
  try{await q.transitionDraft(scope,'op1','confirmed',{expectedState:'uncertain',now:107});}catch{ack=true;}
  await q.transitionDraft(scope,'op1','confirmed',{expectedState:'uncertain',now:108,serverReceipt:{opId:'op1',recordId:'op1',verified:true}});
  return {initial:initial.map(x=>x.state),retry,ack,final:(await q.listDrafts(scope)).map(x=>x.state)};
 });
 assert.deepEqual(final,{initial:['sending','queued'],retry:true,ack:true,final:['confirmed','queued']});
 await context.close();console.log('PASS: offline outbox durable reload, scope, atomic claims and uncertain ACK state');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
