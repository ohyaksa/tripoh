// DEL-01~13 candidate: deterministic, bounded, child-first deletion.
// No Firebase calls here. The adapter must prove a server-side write lock,
// enumerate missing parents and prove all external ownership before any removal.
const ID=/^[-_a-zA-Z0-9]{1,128}$/;
const TOKEN=/^[a-f0-9]{48}$/;
const leaf=Object.freeze({});
const collections=Object.freeze({
 accounting:leaf, accountingClosureHistory:leaf, accountingExpenseVoids:leaf,
 accountingTransferVoids:leaf, accountingClassifications:leaf, accountingExpenses:leaf, accountingTransfers:leaf,
 privateExpenseRestore:{items:leaf}, privateExpenses:{items:leaf},
 guideNotes:leaf, notices:leaf, checklists:leaf, personalChecks:{items:leaf},
 cars:leaf, guestHistory:leaf, menus:{items:{guestOrders:leaf,orders:leaf}},
 covers:leaf, itineraryChanges:leaf, destinations:leaf, visits:leaf,
 segmentWaypoints:leaf, segmentWaypointNotes:leaf, segmentServices:leaf,
 segmentExpenseLinks:leaf, segmentServiceSummaries:leaf, segmentBookingSummaries:leaf,
 schedules:{photos:leaf}, expenses:{receipts:leaf}
});
const shareChildren={guideNotes:leaf,guestMenus:leaf,publicPhotos:leaf};
const inviteChildren={menuOrders:{items:leaf}};
const fail=(message)=>{throw Error(message);};
const validId=(value,pattern=ID)=>typeof value==='string'&&pattern.test(value);
export const TRIP_DELETE_NOTICE='마스터는 출발 전 여행을 영구 삭제할 수 있으며, 해당 여행에 연결된 모든 회원의 자료·개인자료·사진·주문도 함께 삭제됩니다. 삭제 후 프로그램에서 복구할 수 없습니다. 다른 여행과 공용 사진은 삭제하지 않습니다. 연결 정보가 사라진 과거 시험 공유 사본 및 이미 다운로드한 사본은 삭제 대상에서 제외됩니다.';

// A conservative calendar gate: if any time zone has reached departure day,
 // do not allow a pre-departure deletion. Invalid or missing dates fail closed.
export function isPredepartureDeleteTrip(trip,now=Date.now()){
 if(trip?.status!=='계획중'||trip.archived===true||typeof trip.start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(trip.start)||!Number.isFinite(now))return false;
 const start=Date.parse(trip.start+'T00:00:00Z');
 if(!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==trip.start)return false;
 return start>now+14*60*60*1000;
}
export function requirePredepartureDeleteTrip(trip,now=Date.now()){
 if(!isPredepartureDeleteTrip(trip,now))fail('출발 전 계획 중인 여행만 영구 삭제할 수 있습니다.');
}

// Interface contract: list must return missing-parent IDs, all server pages,
// and no out-of-scope rows; external inventory must be exhaustive and bound.
// Only opaque doc IDs are used for walking; no personal field payload needed.
export async function planTripPermanentDelete(tripId,adapter){
 if(!validId(tripId))fail('여행 식별자 확인');
 if(!adapter||typeof adapter.list!=='function'||typeof adapter.external!=='function')fail('삭제 조회 연결 없음');
 const root='trips/'+tripId, result=[], seen=new Set();
 const push=p=>{if(seen.has(p))fail('중복 삭제 경로');seen.add(p);result.push(p);};
 async function walk(parent,shape){
  for(const [name,children] of Object.entries(shape)){
   const path=parent+'/'+name, rows=await adapter.list(path);
   if(!rows||rows.complete!==true||rows.includesMissingParents!==true||!Array.isArray(rows.ids))fail('하위 자료 전수 조회 미확인: '+path);
   if(new Set(rows.ids).size!==rows.ids.length)fail('중복 조회 식별자');
   for(const id of rows.ids){
    if(!validId(id))fail('잘못된 하위 자료 식별자');
    const doc=path+'/'+id;
    await walk(doc,children);
    // Deleting a missing parent is harmless and makes retry idempotent.
    push(doc);
   }
  }
 }
 const ext=await adapter.external(tripId);
 if(!ext||ext.complete!==true||ext.unboundLegacy!==false||!Array.isArray(ext.shares)||!Array.isArray(ext.invites))fail('공유·초대 자료 소유 관계 전수 확인 필요');
 for(const row of ext.invites){
  if(row?.tripId!==tripId||!validId(row.token,TOKEN))fail('다른 여행 초대 경로 차단');
  const p='guestInvites/'+row.token;await walk(p,inviteChildren);push(p);
 }
 for(const row of ext.shares){
  if(row?.tripId!==tripId||!validId(row.token,TOKEN))fail('다른 여행 공유 경로 차단');
  const p='sharedTrips/'+row.token;await walk(p,shareChildren);push(p);push('shareRegistry/'+row.token);
 }
 await walk(root,collections);
 if(ext.restoreJob===true)push('restoreJobs/'+tripId);
 else if(ext.restoreJob!==false)fail('복구 작업 확인 필요');
 return Object.freeze(result);
}

// Deliberately not wired to the production UI until the adapter and Rules
// pass isolated emulator tests. The adapter must never remove a root in remove().
export async function executeTripPermanentDelete({tripId,role,online,confirmFirst,confirmSecond,adapter}){
 if(role!=='master'||online!==true||!validId(tripId))fail('온라인 마스터만 삭제 가능');
 if(typeof confirmFirst!=='function'||typeof confirmSecond!=='function')fail('2회 확인 필요');
 if(!await confirmFirst(tripId)||!await confirmSecond(tripId))return {cancelled:true};
 for(const method of ['preflight','lock','assertLocked','list','external','remove','verifyEmpty','finish'])if(typeof adapter?.[method]!=='function')fail('삭제 안전 연결 미완료: '+method);
 // Before locking, prove that the backend supports complete scoped enumeration.
 if(await adapter.preflight(tripId)!==true)fail('삭제 사전 안전조건 미충족');
 if(await adapter.lock(tripId)!==true)fail('서버 삭제 잠금 실패');
 await adapter.assertLocked(tripId);
 const plan=await planTripPermanentDelete(tripId,adapter);
 for(const path of plan){
  await adapter.assertLocked(tripId);
  await adapter.remove(tripId,path);
 }
 await adapter.assertLocked(tripId);
 if(await adapter.verifyEmpty(tripId)!==true)fail('하위 자료 삭제 확인 실패: 재시도 필요');
 // The root is always last. A failed operation leaves the server lock intact.
 await adapter.finish(tripId);
 return {cancelled:false,removed:plan.length};
}
