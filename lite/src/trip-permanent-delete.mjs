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
export const TRIP_DELETE_NOTICE='마스터는 여행 상태·공유 여부와 관계없이 해당 여행을 영구 삭제할 수 있습니다. 연결된 모든 회원의 개인자료·사진·주문도 함께 삭제되며 복구할 수 없습니다. 다른 여행과 공용 사진은 보호됩니다. 연결 정보가 사라진 공유 사본 및 이미 다운로드한 사본은 삭제 대상에서 제외됩니다.';

// Interface contract: list must return missing-parent IDs, all server pages,
// and no out-of-scope rows; external inventory must be exhaustive and bound.
// Only opaque doc IDs are used for walking; no personal field payload needed.
export async function planTripPermanentDelete(tripId,adapter,{failures=null}={}){
 if(!validId(tripId))fail('여행 식별자 확인');
 if(!adapter||typeof adapter.list!=='function'||typeof adapter.external!=='function')fail('삭제 조회 연결 없음');
 const root='trips/'+tripId, result=[], seen=new Set();
 const push=p=>{if(seen.has(p))fail('중복 삭제 경로');seen.add(p);result.push(p);};
 const record=e=>{if(!failures)throw e;failures.push(e);return false;};
 async function walk(parent,shape){
  let complete=true;
  for(const [name,children] of Object.entries(shape)){
   const path=parent+'/'+name;
   try{
    const rows=await adapter.list(path);
    if(!rows||rows.complete!==true||rows.includesMissingParents!==true||!Array.isArray(rows.ids))fail('하위 자료 전수 조회 미확인: '+path);
    if(new Set(rows.ids).size!==rows.ids.length||rows.ids.some(id=>!validId(id)))fail('잘못된 하위 자료 식별자');
    for(const id of rows.ids){
     const doc=path+'/'+id;
     if(await walk(doc,children))push(doc);
     else complete=false; // Never orphan an unverified descendant.
    }
   }catch(e){complete=record(e);}
  }
  return complete;
 }
 let ext;
 try{
  ext=await adapter.external(tripId);
  if(!ext||ext.complete!==true||ext.unboundLegacy!==false||!Array.isArray(ext.shares)||!Array.isArray(ext.invites))fail('공유·초대 자료 소유 관계 전수 확인 필요');
 }catch(e){record(e);ext=null;}
 if(ext){
  for(const row of ext.invites){
   try{
    if(row?.tripId!==tripId||!validId(row.token,TOKEN))fail('다른 여행 초대 경로 차단');
    const p='guestInvites/'+row.token;if(await walk(p,inviteChildren))push(p);
   }catch(e){record(e);}
  }
  for(const row of ext.shares){
   try{
    if(row?.tripId!==tripId||!validId(row.token,TOKEN))fail('다른 여행 공유 경로 차단');
    const p='sharedTrips/'+row.token;if(await walk(p,shareChildren)){push(p);push('shareRegistry/'+row.token);}
   }catch(e){record(e);}
  }
 }
 await walk(root,collections);
 if(ext?.restoreJob===true)push('restoreJobs/'+tripId);
 else if(ext&&ext.restoreJob!==false)record(Error('복구 작업 확인 필요'));
 return Object.freeze(result);
}

// Only the selected trip may be locked and deleted. Confirmations are required
// before any write, and incomplete cleanup must leave the root available for retry.
export async function executeTripPermanentDelete({tripId,role,online,confirmFirst,confirmSecond,adapter}){
 if(role!=='master'||online!==true||!validId(tripId))fail('온라인 마스터만 삭제 가능');
 if(typeof confirmFirst!=='function'||typeof confirmSecond!=='function')fail('2회 확인 필요');
 if(!await confirmFirst(tripId)||!await confirmSecond(tripId))return {cancelled:true};
 for(const method of ['preflight','lock','assertLocked','list','external','remove','verifyEmpty','finish'])if(typeof adapter?.[method]!=='function')fail('삭제 안전 연결 미완료: '+method);
 // Acquire the UID-bound lock to disable writes and active shared views before cleanup.
 if(await adapter.preflight(tripId)!==true)fail('삭제 대상 연결 확인 실패');
 if(await adapter.lock(tripId)!==true)fail('서버 삭제 잠금 실패');
 let removed=0,lastFailure=null;
 for(let pass=0;pass<2;pass++){
  await adapter.assertLocked(tripId);
  const failures=[],failedPaths=[];
  const plan=await planTripPermanentDelete(tripId,adapter,{failures});
  for(const path of plan){
   // A failed child keeps its ancestors for a retry. Unrelated branches may
   // still be safely removed, but foreign or unidentified paths never are.
   if(failedPaths.some(p=>p.startsWith(path+'/')))continue;
   await adapter.assertLocked(tripId);
   try{await adapter.remove(tripId,path);removed++;}
   catch(e){failures.push(e);failedPaths.push(path);}
  }
  await adapter.assertLocked(tripId);
  if(!failures.length){
   try{
    if(await adapter.verifyEmpty(tripId)!==true)fail('하위 자료 삭제 확인 실패');
   }catch(e){failures.push(e);}
   if(!failures.length){await adapter.finish(tripId);return {cancelled:false,removed};}
  }
  lastFailure=failures[0]??Error('하위 자료 삭제 확인 실패');
 }
 fail('일부 자료 삭제 또는 확인 실패 · 같은 여행에서 영구 삭제를 다시 실행하세요. '+(lastFailure?.message??String(lastFailure)));
}
