import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDraft} from '../src/offline-queue.mjs';
const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'uid',tripId:'trip'};
const expense={kind:'expense-create',payload:{stage:'travel',cat:'식비',place:'fixture',amount:1000,scheduleId:'schedule',authorMemberId:'forged'}};
test('stable draft ID and explicit projection',()=>{
 const r=makeDraft(scope,expense,{now:100,opId:'op-1'});
 assert.equal(r.recordId,'op-1');assert.equal(r.state,'queued');assert.equal(r.payload.authorMemberId,undefined);assert.equal(r.payload.amount,1000);
 assert.notEqual(r.partition,makeDraft({...scope,localId:'other'},expense,{now:100,opId:'op-1'}).partition);
});
test('guest and invalid or unapproved operations rejected',()=>{
 assert.throws(()=>makeDraft({...scope,kind:'guest'},expense,{now:100,opId:'op-1'}));
 assert.throws(()=>makeDraft(scope,{kind:'delete'},{now:100,opId:'op-1'}));
 assert.throws(()=>makeDraft(scope,{...expense,payload:{...expense.payload,amount:-1}},{now:100,opId:'op-1'}));
});
test('guide note preserves expected revision, omits publication authority',()=>{
 const r=makeDraft(scope,{kind:'guide-note-edit',recordId:'krDeparture-dutyfree',baseRev:2,payload:{memo:'fixture',photos:[],checked:true,published:true}},{now:100,opId:'op-2'});
 assert.equal(r.baseRev,2);assert.equal(r.payload.published,undefined);assert.equal(r.payload.memo,'fixture');
});
