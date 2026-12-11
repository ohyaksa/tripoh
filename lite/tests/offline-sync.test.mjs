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
