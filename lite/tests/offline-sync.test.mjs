import test from 'node:test';
import assert from 'node:assert/strict';
import {createTravelStore} from '../src/travel-store.mjs';
import {createOfflineSync} from '../src/offline-sync.mjs';
import {makeDraft} from '../src/offline-queue.mjs';
const scope={kind:'member',projectId:'demo-tripoh-lite',localId:'uid',tripId:'t1'};
const input={stage:'travel',cat:'식비',place:'fixture',amount:1000,scheduleId:'s1'};
function fixture(){
 const data=new Map([['trips/t1',{status:'여행중'}],['trips/t1/schedules/s1',{budget:100,budgetCategory:'식비'}]]);
 let writes=0,uid='uid',lost=false;
 const snap=p=>({exists:()=>data.has(p),data:()=>data.get(p)});
 const db={doc:(_, ...p)=>({path:p.join('/'),id:p.at(-1)}),getDocFromServer:async r=>snap(r.path),runTransaction:async(_,fn)=>{const pending=[];const out=await fn({get:async r=>snap(r.path),set:(r,v)=>pending.push([r.path,v])});for(const [k,v] of pending){data.set(k,v);writes++;}if(lost)throw Object.assign(Error('ack lost'),{code:'unavailable'});return out;}};
 const session=async()=>({uid,role:'member',memberId:'m1'});
 return {data,session,travel:createTravelStore({db,f:{},session,randomId:()=>{throw Error('random ID forbidden');}}),writes:()=>writes,loseAck:()=>{lost=true;},setUid:v=>{uid=v;}};
}
test('stable operation ID creates once, exact match only, no overwrites',async()=>{
 const f=fixture();
 assert.equal((await f.travel.syncNewExpense('t1',input,'op1','uid')).status,'confirmed');
 await f.travel.syncNewExpense('t1',input,'op1','uid');
 assert.equal(f.writes(),1);
 await assert.rejects(f.travel.syncNewExpense('t1',{...input,amount:2000},'op1','uid'),{code:'conflict'});
 assert.equal(f.data.get('trips/t1/expenses/op1').amount,1000);
 f.setUid('other');await assert.rejects(f.travel.syncNewExpense('t1',input,'op2','uid'),{code:'permission-denied'});
 assert.equal(f.writes(),1);
});
test('lost ACK confirmed through server read, missing does not write',async()=>{
 const f=fixture();f.loseAck();
 await assert.rejects(f.travel.syncNewExpense('t1',input,'op1','uid'),{code:'unavailable'});
 assert.equal((await f.travel.syncNewExpense('t1',input,'op1','uid',{verifyOnly:true})).status,'confirmed');
 assert.equal((await f.travel.syncNewExpense('t1',input,'missing','uid',{verifyOnly:true})).status,'missing');
 assert.equal(f.writes(),1);
});
test('changed linked category, archived trip and completed trip reject new write',async()=>{
 const f=fixture();f.data.set('trips/t1/schedules/s1',{budget:100,budgetCategory:'교통'});
 await assert.rejects(f.travel.syncNewExpense('t1',input,'op1','uid'),{code:'conflict'});
 f.data.set('trips/t1',{archived:true});await assert.rejects(f.travel.syncNewExpense('t1',input,'op1','uid'),{code:'permission-denied'});
 f.data.set('trips/t1',{status:'여행완료'});await assert.rejects(f.travel.syncNewExpense('t1',input,'op1','uid'),{code:'failed-precondition'});
 assert.equal(f.writes(),0);
});
test('outbox orchestrator claims once, ACK loss stays uncertain until read confirmation',async()=>{
 const f=fixture();f.loseAck();let row=makeDraft(scope,{kind:'expense-create',payload:input},{now:1,opId:'op1'});
 const q={listDrafts:async()=>[row],transitionDraft:async(s,id,next,opts)=>{assert.equal(row.state,opts.expectedState);row={...row,state:next,receipt:opts.serverReceipt};return row;}};
 const sync=createOfflineSync({api:{session:f.session,travel:f.travel},projectId:scope.projectId,queue:q});
 assert.equal((await sync.sendExpense(scope,'op1')).state,'uncertain');
 await assert.rejects(sync.sendExpense(scope,'op1'));
 assert.equal((await sync.reconcileExpense(scope,'op1')).state,'confirmed');
 assert.equal(f.writes(),1);
});

import {autoSyncExpenses} from '../src/offline-auto-sync.mjs';
test('approved A auto sends queued expenses only, checks owner/trip, uncertain read-only',async()=>{
 const e1=makeDraft(scope,{kind:'expense-create',payload:input},{now:1,opId:'e1'}),e2={...makeDraft(scope,{kind:'expense-create',payload:input},{now:2,opId:'e2'}),state:'uncertain'},e3={...makeDraft(scope,{kind:'expense-create',payload:input},{now:3,opId:'e3'}),state:'sending'},n=makeDraft(scope,{kind:'guide-note-edit',recordId:'krDeparture-dutyfree',baseRev:0,payload:{memo:'note',photos:[]}},{now:4,opId:'n1'});
 const calls=[];const api={session:async()=>({uid:'uid',role:'member'}),travel:{getTripAccess:async id=>({id,status:id==='closed'?'여행완료':'여행중'})}};
 const result=await autoSyncExpenses({api,projectId:scope.projectId,uid:'uid',queue:{pendingExpenseScopes:async()=>[scope,{...scope,localId:'other'},{...scope,tripId:'closed'}],listDrafts:async()=>[e1,e2,e3,n]},sync:{sendExpense:async(s,id)=>{calls.push(['send',id]);return {state:'confirmed'};},reconcileExpense:async(s,id)=>{calls.push(['read',id]);return {state:'confirmed'};}}});
 assert.deepEqual(calls,[['send','e1'],['read','e2']]);assert.deepEqual(result,{confirmed:2,review:0,skippedTrips:1,interrupted:false});
});
test('uncertain result stops one pass; no retries or automatic note publication',async()=>{
 const rows=['e1','e2'].map((opId,i)=>makeDraft(scope,{kind:'expense-create',payload:input},{now:i+1,opId}));let calls=0;
 const r=await autoSyncExpenses({api:{session:async()=>({uid:'uid',role:'member'}),travel:{getTripAccess:async id=>({id,status:'여행중'})}},projectId:scope.projectId,uid:'uid',queue:{pendingExpenseScopes:async()=>[scope],listDrafts:async()=>rows},sync:{sendExpense:async()=>{calls++;return {state:'uncertain'};}}});assert.equal(calls,1);assert.equal(r.interrupted,true);
});
test('post-transaction read failure remains uncertain rather than rejected',async()=>{
 const f=fixture();const q={listDrafts:async()=>[row],transitionDraft:async(s,id,next,opts)=>{row={...row,state:next};return row;}};let row={...makeDraft(scope,{kind:'expense-create',payload:input},{now:1,opId:'e1'}),state:'uncertain'};const sync=createOfflineSync({api:{session:f.session,travel:{syncNewExpense:async()=>{throw Object.assign(Error('denied'),{code:'permission-denied'});}}},projectId:scope.projectId,queue:q});assert.equal((await sync.reconcileExpense(scope,'e1')).state,'uncertain');
});

test('settlement freeze preserves offline original and exact receipt; reopened ledger accepts same ID once',async()=>{
 const f=fixture(),close='trips/t1/accounting/closure';
 await f.travel.syncNewExpense('t1',input,'already','uid');
 for(const state of ['checking','closed']){
  f.data.set(close,{state});
  await assert.rejects(f.travel.syncNewExpense('t1',input,'late','uid'),{code:'settlement-hold'});
  assert.equal((await f.travel.syncNewExpense('t1',input,'already','uid')).status,'confirmed');
  assert.equal((await f.travel.syncNewExpense('t1',input,'late','uid',{verifyOnly:true})).status,'missing');
  assert.equal(f.writes(),1);
 }
 f.data.delete(close);await f.travel.syncNewExpense('t1',input,'late','uid');await f.travel.syncNewExpense('t1',input,'late','uid');assert.equal(f.writes(),2);
 assert.equal(f.data.has('trips/t1/accountingExpenses/late'),false);
});
test('settlement hold returns to queued without losing payload, then sends once after reopening',async()=>{
 const f=fixture();let row=makeDraft(scope,{kind:'expense-create',payload:input},{now:1,opId:'late'});
 const q={listDrafts:async()=>[row],transitionDraft:async(s,id,next,opts)=>{assert.equal(row.state,opts.expectedState);row={...row,state:next,holdReason:opts.noWriteReason};return row;}};
 const sync=createOfflineSync({api:{session:f.session,travel:f.travel},projectId:scope.projectId,queue:q});
 f.data.set('trips/t1/accounting/closure',{state:'checking'});
 assert.equal((await sync.sendExpense(scope,'late')).holdReason,'settlement-hold');assert.equal(row.state,'queued');assert.equal(row.payload.amount,1000);assert.equal(f.writes(),0);
 f.data.delete('trips/t1/accounting/closure');assert.equal((await sync.sendExpense(scope,'late')).state,'confirmed');assert.equal(f.writes(),1);
});
test('auto pass stops sending held trip records but continues other eligible trips',async()=>{
 const other={...scope,tripId:'t2'},rows=s=>['e1','e2'].map((opId,i)=>makeDraft(s,{kind:'expense-create',payload:input},{now:i+1,opId})),calls=[];
 const result=await autoSyncExpenses({api:{session:async()=>({uid:'uid',role:'member'}),travel:{getTripAccess:async id=>({id,status:'여행중'})}},projectId:scope.projectId,uid:'uid',queue:{pendingExpenseScopes:async()=>[scope,other],listDrafts:async s=>rows(s)},sync:{sendExpense:async(s,id)=>{calls.push(s.tripId+':'+id);return s.tripId==='t1'?{state:'queued',holdReason:'settlement-hold'}:{state:'confirmed'};}}});
 assert.deepEqual(calls,['t1:e1','t2:e1','t2:e2']);assert.equal(result.confirmed,2);assert.equal(result.review,1);assert.equal(result.skippedTrips,1);
});
