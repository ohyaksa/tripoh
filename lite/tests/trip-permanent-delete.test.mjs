import test from 'node:test';
import assert from 'node:assert/strict';
import {planTripPermanentDelete,executeTripPermanentDelete,TRIP_DELETE_NOTICE} from '../src/trip-permanent-delete.mjs';
import {createFirebaseTripDeleteAdapter} from '../src/firebase-trip-delete.mjs';
const t='trip-a', other='trip-b', token='a'.repeat(48), invite='b'.repeat(48);
function fixture(){
 const data=new Map([
 ['trips/trip-a/privateExpenses',['member-a']],['trips/trip-a/privateExpenses/member-a/items',['item-a']],
 ['trips/trip-a/schedules',['missing-parent']],['trips/trip-a/schedules/missing-parent/photos',['photo']],
 ['trips/trip-a/menus',['meal']],['trips/trip-a/menus/meal/items',['food']],['trips/trip-a/menus/meal/items/food/orders',['member-a']],
 ['sharedTrips/'+token+'/publicPhotos',['photo']],['guestInvites/'+invite+'/menuOrders',['missing-order']],['guestInvites/'+invite+'/menuOrders/missing-order/items',['food']]
 ]);
 const log=[];const adapter={
  preflight:async()=>true,lock:async()=>{log.push('lock');return true;},assertLocked:async()=>{},
  list:async p=>({complete:true,includesMissingParents:true,ids:data.get(p)??[]}),
  external:async()=>({complete:true,unboundLegacy:false,restoreJob:true,shares:[{tripId:t,token}],invites:[{tripId:t,token:invite}]}),
  remove:async(_,p)=>log.push(p),verifyEmpty:async()=>true,finish:async()=>log.push('trips/'+t)
 };return {adapter,log};
}
const args=adapter=>({tripId:t,role:'master',online:true,confirmFirst:async()=>true,confirmSecond:async()=>true,adapter});
test('explicit child first including missing parents and other-member private records',async()=>{
 const {adapter}=fixture(), plan=await planTripPermanentDelete(t,adapter);
 for(const [child,parent] of [['trips/trip-a/privateExpenses/member-a/items/item-a','trips/trip-a/privateExpenses/member-a'],['trips/trip-a/schedules/missing-parent/photos/photo','trips/trip-a/schedules/missing-parent'],['guestInvites/'+invite+'/menuOrders/missing-order/items/food','guestInvites/'+invite],['sharedTrips/'+token+'/publicPhotos/photo','shareRegistry/'+token]]) {
  assert.ok(plan.includes(child));assert.ok(plan.indexOf(child)<plan.indexOf(parent));
 }
 assert.ok(!plan.includes('trips/'+t));assert.ok(!plan.some(p=>p.includes(other)||p.startsWith('groups/')||p.startsWith('members/')||p.startsWith('assets/')));
});
test('both confirmations required and member/offline denied',async()=>{
 const {adapter,log}=fixture();
 for(const overrides of [{confirmFirst:async()=>false},{confirmSecond:async()=>false}])assert.deepEqual(await executeTripPermanentDelete({...args(adapter),...overrides}),{cancelled:true});
 for(const overrides of [{role:'member'},{online:false}])await assert.rejects(executeTripPermanentDelete({...args(adapter),...overrides}));
 assert.deepEqual(log,[]);
});
test('root last, verified empty required',async()=>{
 const {adapter,log}=fixture();const result=await executeTripPermanentDelete(args(adapter));
 assert.equal(result.cancelled,false);assert.equal(log[0],'lock');assert.equal(log.at(-1),'trips/'+t);
 const rejected=fixture();rejected.adapter.verifyEmpty=async()=>false;
 await assert.rejects(executeTripPermanentDelete(args(rejected.adapter)),/삭제 확인 실패/);assert.ok(!rejected.log.includes('trips/'+t));
});
test('unbound legacy, foreign references and incomplete enumeration keep root for retry, safe branches continue',async()=>{
 for(const change of [
  a=>a.external=async()=>({complete:true,unboundLegacy:true,restoreJob:false,shares:[],invites:[]}),
  a=>a.external=async()=>({complete:true,unboundLegacy:false,restoreJob:false,shares:[{tripId:other,token}],invites:[]}),
  a=>{const list=a.list;a.list=async p=>p==='trips/trip-a/schedules/missing-parent/photos'?{complete:false,includesMissingParents:false,ids:[]}:list(p);}
 ]){
  const {adapter,log}=fixture();change(adapter);await assert.rejects(executeTripPermanentDelete(args(adapter)));
  assert.ok(log.includes('trips/trip-a/privateExpenses/member-a/items/item-a'));
  assert.ok(!log.includes('trips/'+t));assert.ok(!log.some(p=>p.includes(other)));
  if(log.includes('sharedTrips/'+token))assert.ok(log.includes('sharedTrips/'+token+'/publicPhotos/photo'));
 }
});
test('retry known branches without deleting an ancestor of a failed child',async()=>{
 const {adapter,log}=fixture(),remove=adapter.remove;
 const child='trips/trip-a/schedules/missing-parent/photos/photo',parent='trips/trip-a/schedules/missing-parent';
 adapter.remove=async(t,p)=>{if(p===child)throw Error('photo network error');return remove(t,p);};
 await assert.rejects(executeTripPermanentDelete(args(adapter)),/photo network error/);
 assert.ok(!log.includes(parent));assert.ok(!log.includes('trips/'+t));assert.ok(log.includes('trips/trip-a/privateExpenses/member-a/items/item-a'));
 const retry=fixture(),r=retry.adapter.remove;let once=true;
 retry.adapter.remove=async(t,p)=>{if(p===child&&once){once=false;throw Error('temporary');}return r(t,p);};
 assert.equal((await executeTripPermanentDelete(args(retry.adapter))).cancelled,false);
 assert.ok(retry.log.indexOf(child)<retry.log.indexOf(parent));
});
test('failure, missing adapter or failed preflight cannot delete root',async()=>{
 const {adapter,log}=fixture();adapter.remove=async()=>{throw Error('network');};await assert.rejects(executeTripPermanentDelete(args(adapter)),/network/);assert.deepEqual(log,['lock']);
 const second=fixture();second.adapter.preflight=async()=>false;await assert.rejects(executeTripPermanentDelete(args(second.adapter)));assert.deepEqual(second.log,[]);
 await assert.rejects(executeTripPermanentDelete(args({})));
});
test('notice states scope, irreversibility and external-copy limit',()=>{for(const word of ['마스터','개인자료','복구','다른 여행','공용 사진','다운로드'])assert.ok(TRIP_DELETE_NOTICE.includes(word));});

test('production linked-only accepts current shares without date/state proof and has no eight-link cap',async()=>{
 const rows=Array.from({length:12},(_,i)=>({id:i.toString(16).padStart(48,'0'),data:()=>({tripId:t,epoch:0})}));
 let writes=0,lookups=0;
 const snap=v=>({exists:()=>v!==null,data:()=>v});
 const db={
  doc:(_, ...p)=>p.join('/'),collection:(_,name)=>name,where:()=>null,limit:()=>null,query:name=>name,
  getDocsFromServer:async q=>{lookups++;return q==='shareRegistry'?{docs:rows}:q==='guestInvites'?{docs:[{id:invite,data:()=>({tripId:t})}]}:{empty:true};},
  getDocFromServer:async p=>snap(p==='restoreJobs/'+t?null:{status:'여행완료',archived:true,start:'invalid',schema:2,active:true}),
  runTransaction:async(_,fn)=>fn({get:async p=>snap(p==='trips/'+t?{status:'여행완료',archived:true,start:'invalid'}:null),set:()=>{writes++;}})
 };
 const adapter=createFirebaseTripDeleteAdapter({db,f:{},session:async()=>({role:'master',uid:'test'}),projectId:'demo-tripoh-lite',idToken:async()=>'',linkedOnly:true});
 assert.equal(await adapter.preflight(t),true);assert.equal(writes,0);assert.equal(lookups,0);
 assert.equal(await adapter.lock(t),true);assert.equal(writes,1);
 const inventory=await adapter.external(t);assert.equal(inventory.shares.length,12);assert.deepEqual(inventory.invites,[{tripId:t,token:invite}]);
});
