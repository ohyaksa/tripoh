import test from 'node:test';
import assert from 'node:assert/strict';
import {planTripPermanentDelete,executeTripPermanentDelete,TRIP_DELETE_NOTICE,isPredepartureDeleteTrip} from '../src/trip-permanent-delete.mjs';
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
test('unbound legacy, foreign references, incomplete enumeration stop before deletes',async()=>{
 for(const change of [
  a=>a.external=async()=>({complete:true,unboundLegacy:true,restoreJob:false,shares:[],invites:[]}),
  a=>a.external=async()=>({complete:true,unboundLegacy:false,restoreJob:false,shares:[{tripId:other,token}],invites:[]}),
  a=>a.list=async()=>({complete:true,includesMissingParents:false,ids:[]})
 ]){const {adapter,log}=fixture();change(adapter);await assert.rejects(executeTripPermanentDelete(args(adapter)));assert.deepEqual(log,['lock']);}
});
test('failure, missing adapter or failed preflight cannot delete root',async()=>{
 const {adapter,log}=fixture();adapter.remove=async()=>{throw Error('network');};await assert.rejects(executeTripPermanentDelete(args(adapter)),/network/);assert.deepEqual(log,['lock']);
 const second=fixture();second.adapter.preflight=async()=>false;await assert.rejects(executeTripPermanentDelete(args(second.adapter)));assert.deepEqual(second.log,[]);
 await assert.rejects(executeTripPermanentDelete(args({})));
});
test('notice states scope, irreversibility and external-copy limit',()=>{for(const word of ['마스터','개인자료','복구','다른 여행','공용 사진','다운로드'])assert.ok(TRIP_DELETE_NOTICE.includes(word));});

test('predeparture gate: planned future only, no archived, invalid dates or departure day',()=>{
 const now=Date.parse('2026-12-27T12:00:00Z'),trip={status:'계획중',start:'2026-12-29',archived:false};
 assert.equal(isPredepartureDeleteTrip(trip,now),true);
 for(const patch of [{start:'2026-12-28'},{start:'2026-12-27'},{start:'2027-02-30'},{start:''},{status:'여행중'},{status:'여행완료'},{archived:true}])assert.equal(isPredepartureDeleteTrip({...trip,...patch},now),false);
 assert.equal(isPredepartureDeleteTrip(trip,NaN),false);
});

test('past trial share and invitation are eligible only with proven ownership; active share blocks before lock',async()=>{
 const rows=[{id:token,data:()=>({tripId:t,epoch:0})}];
 function mock({active=true,epoch=1,exists=true,proof=true,legacy=false}={}){
  let writes=0;
  const snap=v=>({exists:()=>v!==null,data:()=>v});
  const db={
   doc:(_, ...p)=>p.join('/'),collection:(_,name)=>name,where:()=>null,limit:()=>null,query:name=>name,
   getDocsFromServer:async q=>q==='shareRegistry'?{docs:rows}:q==='guestInvites'?{docs:[{id:invite,data:()=>({tripId:t})}]}:{empty:!legacy},
   getDocFromServer:async p=>snap(p==='trips/'+t?{status:'계획중',start:'2099-12-31',shareEpoch:epoch}:p==='sharedTrips/'+token&&exists?{schema:2,active}:null),
   runTransaction:async()=>{writes++;throw Error('must not write during preflight');}
  };
  const adapter=createFirebaseTripDeleteAdapter({db,f:{},session:async()=>({role:'master',uid:'test'}),projectId:'demo-tripoh-lite',idToken:async()=>'',emulatorOrigin:'http://127.0.0.1:8080',inventoryProof:async()=>proof,predepartureOnly:true});
  return {adapter,writes:()=>writes};
 }
 for(const config of [{active:false,epoch:0},{active:true,epoch:1},{exists:false,epoch:0}]){
  const {adapter,writes}=mock(config);assert.equal(await adapter.preflight(t),true);
  const inventory=await adapter.external(t);assert.deepEqual(inventory.shares,[{tripId:t,token}]);assert.deepEqual(inventory.invites,[{tripId:t,token:invite}]);assert.equal(writes(),0);
 }
 const current=mock({active:true,epoch:0});await assert.rejects(current.adapter.preflight(t),/현재 공유 중/);assert.equal(current.writes(),0);
 const unknown=mock({proof:false});assert.equal(await unknown.adapter.preflight(t),false);assert.equal(unknown.writes(),0);
 const legacy=mock({legacy:true});await assert.rejects(legacy.adapter.preflight(t),/구형 공유/);assert.equal(legacy.writes(),0);
});
