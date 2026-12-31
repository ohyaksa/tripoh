import {freshPresentation} from './fresh-presentation.mjs';
// G3-005: fresh empty trip, no legacy selection, freeze, manifest or migration.
// Existing G2 canonical item API remains the single writer. Trip header and
// route are access metadata, not a second copy of schedules/services.
import {assertFreshPlanConnection,PLAN_SCHEMA} from './plan-vnext-store.mjs';
import {tripData,createTravelStore} from './travel-store.mjs';
import {checkedPlan,emptyPlan,routeIndex,routeDelta,assertLink,dayDate} from './route-plan.mjs';
import {MAX_LINKED_STAY_NIGHTS} from './plan-vnext-stay.mjs';
import {sealFreshExpenseDraft,sealFreshPersonalDraft} from './fresh-draft.mjs';
import {sealRecovery,openRecovery} from './plan-vnext-recovery.mjs';
import {createFreshLinks} from './plan-fresh-links.mjs';
import {connectIsolatedPlan} from './firebase-adapter.mjs';
const safe=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(x))throw Error('여행 ID 확인');return x;};
export function connectFreshIsolatedPlan({db,f,session,randomId,control=null,groupLinks=null}){
 assertFreshPlanConnection(f);
 const links=createFreshLinks({db,f,session});
 const existing=connectIsolatedPlan({db,f,session,randomId});
 const travel=createTravelStore({db,f,session,randomId});
 const ref=(...p)=>db.doc(f,...p);
 async function createTrip(input){
  const u=await session();if(u?.role!=='master'||!u.uid)throw Error('마스터만 가능');
  if(input.services?.length||input.waypoints?.length||input.schedules?.length)throw Error('여행 생성 후 공통 입력에서 등록하세요.');
  const t=safe(randomId()),base=tripData(input),plan=checkedPlan(input.plan??emptyPlan(),base);
  if(base.status==='여행완료')throw Error('신규 여행은 완료 상태로 등록할 수 없습니다.');
  const edits=routeDelta(emptyPlan(),plan);
  if(edits.length>16)throw Error('최초 여행지·구간은 16개 이하로 등록하세요.');
  const header={...base,freshEpoch:crypto.randomUUID(),scheduleRevision:0,...(plan.destinations.length?{route:routeIndex(plan,1),routeWrite:1}:{})};
  const reserved=groupLinks?await groupLinks.reserve(header.groupId,t,header.freshEpoch):false;
  const tx=db.writeBatch(f);if(reserved)groupLinks.bind(tx,header.groupId,t);tx.set(ref('trips',t),header);tx.set(ref('planVNextTrips',t),{schema:PLAN_SCHEMA,rev:0,op:'fresh',closed:false});
  for(const {kind,id,data} of edits)tx.set(ref('trips',t,kind,safe(id)),data);
  const after=await session();if(after.uid!==u.uid||after.role!==u.role)throw Error('계정 변경');
  try{await tx.commit();return t;}catch(e){if(reserved)try{await groupLinks.release(header.groupId,t,header.freshEpoch);}catch{}throw e;}
 }
 // No fallback: incomplete/unknown roots are excluded by the canonical list.
 const validEpoch=e=>typeof e==='string'&&/^[0-9a-f-]{36}$/.test(e);
 async function getTripAccess(t){const h=await travel.getTripAccess(t);if(!validEpoch(h.freshEpoch))throw Error('이전 세대 여행 접근 차단');return h;}
 async function listTrips(){const before=await session(),rows=[];for(const h of await travel.listTrips()){if(h.archived||!validEpoch(h.freshEpoch))continue;try{if(before.role==='master'&&(await db.getDocFromServer(ref('tripDeletionJobs',h.id))).exists())continue;const r=await db.getDocFromServer(ref('planVNextTrips',h.id));if(r.exists()&&r.data().schema===PLAN_SCHEMA)rows.push(h);}catch(e){if(e.code!=='permission-denied')throw e;/* inaccessible / active delete: do not block other trips */}}const after=await session();if(before.uid!==after.uid||before.role!==after.role||before.memberId!==after.memberId)throw Error('계정 변경');return rows;}
 const master=async()=>{const u=await session();if(u?.role!=='master')throw Error('마스터만 가능');return u;};
 async function mutateHeader(t,expected,build){
  const u=await master(),h=await getTripAccess(t),r=ref('trips',t),c=ref('planVNextTrips',t);
  if(!expected||h.freshEpoch!==expected.freshEpoch||h.scheduleRevision!==expected.scheduleRevision)throw Error('여행 정보 변경 · 다시 조회');
  const plan=await travel.getRoute(h);
  return db.runTransaction(f,async tx=>{
   const [a,b]=await Promise.all([tx.get(r),tx.get(c)]);if(!a.exists()||!b.exists())throw Error('신규 여행 없음');
   const old=a.data(),root=b.data();if(old.freshEpoch!==expected.freshEpoch||old.scheduleRevision!==expected.scheduleRevision||root.rev!==expected.revision||old.archived||root.closed)throw Error('여행 변경 또는 잠금 · 다시 조회');
   const {data,edits=[]}=build(old,root,plan);
   const next=await session();if(next.uid!==u.uid||next.role!==u.role)throw Error('계정 변경');
   tx.set(r,{...data,scheduleRevision:old.scheduleRevision+1});for(const e of edits)tx.set(ref('trips',t,e.kind,safe(e.id)),e.data);
  });
 }
 async function updateTrip(t,input,expected){return mutateHeader(t,expected,(old,root,plan)=>{
  if(old.status==='여행완료')throw Error('완료 여행은 재개방 후 수정');
  const d=tripData({...input,status:old.status});if(d.groupId!==old.groupId)throw Error('그룹 변경 금지');
  const next=checkedPlan(input.plan??plan,d),edits=routeDelta(plan,next);
  const timing=['start','scope','people'].some(k=>d[k]!==old[k])||d.end<old.end;
  if(root.rev>0&&(timing||edits.length))throw Error('연결 자료가 있는 여행의 날짜·인원·구간 수정은 보호됩니다.');
  if(timing)throw Error('기존 시작일·축소·인원·여행구분 보호');
  if(edits.length>16||['destinations','visits'].some(k=>edits.filter(e=>e.kind===k&&e.create).length>1))throw Error('구간 수정 시 여행지·방문은 각각 한 개씩 추가 저장하세요.');
  const changed=edits.length||JSON.stringify(next)!==JSON.stringify(plan);
  if(root.rev>0&&changed)throw Error('연결 구간 보호');
  const route=changed&&next.destinations.length?{route:routeIndex(next,(old.route?.revision??0)+1),routeWrite:(old.routeWrite??0)+1}:{};
  return {data:{...old,...d,...route},edits};
 });}
 async function updatePresentation(t,input,expected){const display=freshPresentation(input);return mutateHeader(t,expected,(old)=>{if(old.status==='여행완료')throw Error('완료 여행은 재개방 후 수정');return {data:{...old,...display}};});}
 async function setCompleted(t,complete,expected){return mutateHeader(t,expected,(old)=>{
  if(complete=== (old.status==='여행완료'))throw Error('여행 상태 다시 조회');
  return {data:{...old,status:complete?'여행완료':'완료 대기중'}};
 });}
 async function readWorkspace(t){const h=await getTripAccess(t),v=await existing.planVNext.readWorkspace(t),after=await getTripAccess(t);if(h.scheduleRevision!==after.scheduleRevision||h.freshEpoch!==after.freshEpoch)throw Error('여행 변경 · 다시 조회');const r=await db.getDocFromServer(ref('planVNextTrips',t));if(!r.exists()||r.data().rev!==v.revision)throw Error('여행 변경 · 다시 조회');return {...v,tripInfo:{...v.tripInfo,scope:h.scope,region:h.region,area:h.area,country:h.country},freshEpoch:h.freshEpoch,scheduleRevision:h.scheduleRevision,restoredLocked:r.data().closed===true};}
 async function syncExpense(t,pass,envelope){const u=await session(),h=await getTripAccess(t);if(u.role!=='member'||h.status==='여행완료')throw Error('회원 및 여행 상태 확인');const v=await openRecovery(envelope,pass,'fresh-expense-v2',u.uid,t);if(v.epoch!==h.freshEpoch||v.memberId!==u.memberId)throw Error('이전 세대 대기자료 차단');return existing.planVNext.syncExpense(t,pass,v.inner);}
 async function queuePersonal(t,key,data,expectedRevision,pass){const u=await session(),h=await getTripAccess(t);if(!u.uid||h.status==='여행완료'||data.kind!=='record')throw Error('개인 기록 대기 조건 확인');return sealFreshPersonalDraft(u.uid,t,h.freshEpoch,key,data,expectedRevision,pass);}
 async function syncPersonal(t,pass,envelope){const u=await session(),h=await getTripAccess(t),v=await openRecovery(envelope,pass,'fresh-personal-v2',u.uid,t);if(v.epoch!==h.freshEpoch||h.status==='여행완료'||v.data.kind!=='record')throw Error('이전 세대 또는 완료 여행 차단');const before=(await existing.planVNext.readPersonalExtras(t)).find(x=>x.id===v.key);if(before?.revision===v.expectedRevision+1&&['kind','text','asset'].every(k=>before[k]===v.data[k]))return {acknowledged:true,replayed:true};await existing.planVNext.savePersonalExtra(t,safe(v.key),v.data,v.expectedRevision);return {acknowledged:true,replayed:false};}
 const blocked=async()=>{throw Error('이전 세대 저장 경로 비활성');};
 async function queueExpense(t,req,pass){const u=await session(),h=await getTripAccess(t);return sealFreshExpenseDraft(u,t,h.freshEpoch,req,pass);}
 async function exportArchive(t,scope,pass){const u=await session(),h=await getTripAccess(t),inner=await existing.planVNext.exportArchive(t,scope,pass);return sealRecovery({epoch:h.freshEpoch,inner},pass,'fresh-archive-'+scope,u.uid,t);}
 async function previewArchive(t,scope,pass,e){const u=await session(),h=await getTripAccess(t),v=await openRecovery(e,pass,'fresh-archive-'+scope,u.uid,t);if(v.epoch!==h.freshEpoch)throw Error('이전 세대 백업 차단');return existing.planVNext.previewArchive(t,scope,pass,v.inner);}
 
 const domainSave=async(t,req)=>{
  for(const r of req.records??[])if(r.kind==='stay'&&(Date.parse(r.checkout)-Date.parse(r.checkin))/86400000>MAX_LINKED_STAY_NIGHTS)throw Error('신규 숙박은 최대 14박입니다.');
  return existing.planVNext.saveDomains(t,req);
 };
 const saveSchedule=async(t,req)=>{
  const trip=await getTripAccess(t),route=await travel.getRoute(trip);
  assertLink(req.input,route,trip);if(req.input.day<1||dayDate(trip,req.input.day)>trip.end)throw Error('여행 기간 확인');
  return existing.planVNext.saveSchedule(t,req);
 };
 async function copyOwnPersonalExtra(req){await getTripAccess(req.sourceTripId);await getTripAccess(req.targetTripId);return existing.planVNext.copyOwnPersonalExtra(req);}
 const planVNext=Object.freeze({...existing.planVNext,copyOwnPersonalExtra,...links,...(control??{}),queuePersonal,syncPersonal,readWorkspace,queueExpense,syncExpense,exportArchive,previewArchive,persistExpenseDraft:blocked,reconnectExpenseDraft:blocked,persistGuideDraft:blocked,reconnectGuideDraft:blocked,stageArchive:blocked,openStagedArchive:blocked,saveSchedule,saveDomains:domainSave,saveFromRoute:domainSave,saveFromSchedule:domainSave,saveFromService:domainSave});
 return Object.freeze({fresh:true,createTrip,listTrips,getTripAccess,getRoute:travel.getRoute,updateTrip,updatePresentation,setCompleted,planVNext});
}

