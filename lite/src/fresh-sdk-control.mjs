import {DEMO_MARKER,productionFreshMarker,markerMatches} from './g4-target.mjs';
// G3-011: ordinary master SDK only, actual canonical source documents.
// This adapter never imports an owner/Admin or backup signing authority.
import {publicScheduleSource,preparePublicScheduleSources} from './fresh-share-schedules.mjs';
import {randomId,memberGroups} from './core.mjs';
import {assertFreshPlanConnection} from './plan-vnext-store.mjs';
import {projectExtras} from './plan-vnext-extras.mjs';
import {settlementStatus} from './group-settlement-status.mjs';
const key=k=>{if(typeof k!=='string'||! /^[a-f0-9]{48}$/.test(k))throw Error('공유 ID 확인');return k;};
export function createFreshSdkControl({db,f,session}){
 assertFreshPlanConnection(f);const ref=(...p)=>db.doc(f,...p);
 const get=async(...p)=>{const s=await db.getDocFromServer(ref(...p));return s.exists()?s.data():null;};
 const rows=async(...p)=>(await db.getDocsFromServer(db.collection(f,...p))).docs.map(s=>({id:s.id,data:s.data()}));
 const master=async()=>{const m=await session();if(m.role!=='master')throw Error('마스터만 가능');return m;};
 const header=async(t,epoch)=>{await master();const h=await get('trips',t),r=await get('planVNextTrips',t);if(!h||!r||h.freshEpoch!==epoch||h.archived||await get('tripDeletionJobs',t))throw Error('신규 여행 및 세대 확인');return {h,r};};
 async function listFreshShares({tripId:t,epoch}){
  const {h,r}=await header(t,epoch);
  async function query(c){return (await db.getDocsFromServer(db.query(db.collection(f,c),db.where('tripId','==',t)))).docs;}
  const shares=[];for(const d of await query('shareRegistry')){const x=d.data();if(x.freshEpoch!==epoch)continue;const v=await get('sharedTrips',d.id);if(!v)continue;
   const current=x.sourceRevision===r.rev&&x.headerRevision===h.scheduleRevision&&x.epoch===(h.shareEpoch??0);
   const staged=x.stageVersion===1;
   shares.push({key:d.id,active:v.active===true&&(!staged||current),photoCount:v.photoKeys?.length??0,
    ...(staged?{state:v.revoked?'revoked':!current?'stale':v.active?'active':'pending',cursor:x.cursor,total:x.scheduleIds.length+x.photoIds.length}:{} )});}
  const invites=(await query('guestInvites')).filter(d=>d.data().freshEpoch===epoch).map(d=>{const x=d.data();return {key:d.id,name:x.name,active:x.active&&shares.some(s=>s.key===x.shareToken&&s.active),accepted:!!x.acceptedAt,shareToken:x.shareToken};});
  await master();return {shares,invites};
 }
 async function publishFreshShare({tripId:t,epoch,revision,photoIds=[],confirmation}){
  if(confirmation!=='PUBLISH_SELECTED_SHARE'||!Array.isArray(photoIds)||photoIds.length>20||new Set(photoIds).size!==photoIds.length)throw Error('공유 범위 확인');
  const {h,r}=await header(t,epoch);if(r.rev!==revision)throw Error('최신 일정 확인');
  const schedules=preparePublicScheduleSources(await rows('planVNextTrips',t,'items'),h);
  const photos=await Promise.all(photoIds.map(async i=>{const data=await get('planVNextTrips',t,'media',key(i));if(!data)throw Error('선택 사진 없음');return {id:i,data};}));
  const k=randomId(),p=ref('sharedTrips',k),reg=ref('shareRegistry',k),b=db.writeBatch(f);
  b.set(reg,{tripId:t,epoch:h.shareEpoch??0,freshEpoch:epoch,sourceRevision:revision,headerRevision:h.scheduleRevision,scheduleIds:schedules.map(x=>x.id),photoIds,cursor:0,stageVersion:1});
  b.set(p,{schema:2,stageVersion:1,active:false,revoked:false,trip:Object.fromEntries(['name','region','start','end','scope'].map(k=>[k,h[k]])),schedules:[],expenses:[],notices:[],stats:{},photoKeys:photoIds,updatedAt:db.serverTimestamp()});
  await b.commit();
  return resumeFreshShare({tripId:t,epoch,shareToken:k,confirmation:'RESUME_SELECTED_SHARE'});
 }
 // A reconnect resumes the exact original manifest and token, never creates a
 // second link. Each step reads current state and advances atomically.
 async function resumeFreshShare({tripId:t,epoch,shareToken:k,confirmation}){
  if(confirmation!=='RESUME_SELECTED_SHARE')throw Error('공유 재개 확인');
  key(k);const u=await master();await header(t,epoch);
  const reg=ref('shareRegistry',k),pub=ref('sharedTrips',k);
  for(let n=0;n<=420;n++){
   const who=await master();if(who.uid!==u.uid)throw Error('계정 변경');
   let state,observed=-1;
   try{state=await db.runTransaction(f,async tx=>{
    const [rs,ps,hs,rr,job]=await Promise.all([tx.get(reg),tx.get(pub),tx.get(ref('trips',t)),tx.get(ref('planVNextTrips',t)),tx.get(ref('tripDeletionJobs',t))]);
    const r=rs.data(),p=ps.data(),h=hs.data(),root=rr.data();
    if(!r||!p||!h||!root||job.exists()||r.stageVersion!==1||p.stageVersion!==1||r.tripId!==t||r.freshEpoch!==epoch||h.freshEpoch!==epoch||h.archived||p.revoked||r.sourceRevision!==root.rev||r.headerRevision!==h.scheduleRevision||r.epoch!==(h.shareEpoch??0))throw Error('공유 원본 변경 또는 철회 · 새 공유 필요');
    observed=r.cursor;
    const total=r.scheduleIds.length+r.photoIds.length;
    if(!Number.isSafeInteger(r.cursor)||r.cursor<0||r.cursor>total||total>420)throw Error('공유 진행 상태 확인');
    if(p.active){if(r.cursor!==total)throw Error('공유 진행 상태 확인');return 'active';}
    if(r.cursor===total){tx.update(pub,{active:true});return 'active';}
    const photo=r.cursor>=r.scheduleIds.length,i=photo?r.photoIds[r.cursor-r.scheduleIds.length]:r.scheduleIds[r.cursor];
    const src=await tx.get(ref('planVNextTrips',t,photo?'media':'items',i)),v=src.data();
    const data=photo?v:publicScheduleSource(v);
    if(!data)throw Error('선택 원본 없음 · 공유 철회 후 다시 선택');
    tx.set(ref('sharedTrips',k,photo?'publicPhotos':'publicSchedules',i),data);tx.update(reg,{cursor:r.cursor+1});
    return 'pending';
   });}catch(error){
    // Competing normal clients can observe a Rules permission-denied rather
    // than a transaction abort. Retry ONLY on verified progress of this exact
    // immutable private manifest. Never swallow revocation or an actual denial.
    if(observed<0||!['permission-denied','aborted'].includes(error?.code))throw error;
    const [r,p]=await Promise.all([get('shareRegistry',k),get('sharedTrips',k)]);
    if(r?.tripId!==t||r.freshEpoch!==epoch||r.stageVersion!==1||p?.stageVersion!==1||p.revoked!==false||!(r.cursor>observed||p.active===true&&r.cursor===r.scheduleIds.length+r.photoIds.length))throw error;
    continue;
   }
   if(state==='active')return k;
  }
  throw Error('공유 처리 한도 · 동일 링크 재개 가능');
 }
 async function revokeFreshShare({tripId:t,epoch,shareToken:k}){
  await header(t,epoch);const x=await get('shareRegistry',key(k));if(x?.tripId!==t||x.freshEpoch!==epoch||x.stageVersion!==1)throw Error('신규 공유 확인');
  const p=ref('sharedTrips',k);
  await db.runTransaction(f,async tx=>{const d=(await tx.get(p)).data();if(!d||d.stageVersion!==1)throw Error('신규 공유 확인');if(d.revoked!==true)tx.update(p,{active:false,revoked:true});});return true;
 }
 // Only remove already revoked public projections. Keep tombstone/manifest
 // and guest history, never delete source travel data or user-owned photos.
 async function cleanupRevokedShare({tripId:t,epoch,shareToken:k,confirmation}){
  if(confirmation!=='CLEANUP_REVOKED_PROJECTION')throw Error('공유 복사본 정리 확인');
  const u=await master();await header(t,epoch);const r=await get('shareRegistry',key(k)),p=await get('sharedTrips',k);
  if(r?.tripId!==t||r.freshEpoch!==epoch||r.stageVersion!==1||p?.stageVersion!==1||p.revoked!==true||p.active!==false)throw Error('철회한 공유만 정리 가능');
  const paths=[...r.scheduleIds.map(i=>['publicSchedules',i]),...r.photoIds.map(i=>['publicPhotos',i])].slice(0,r.cursor);
  let removed=0;
  for(const [kind,i] of paths){
   const who=await master();if(who.uid!==u.uid)throw Error('계정 변경 · 정리 재개 가능');
   const d=ref('sharedTrips',k,kind,i);
   const result=await db.runTransaction(f,async tx=>{const s=await tx.get(d);if(!s.exists())return false;tx.delete(d);return true;});
   if(result)removed++;
  }
  return {removed,projectionClean:true,sourcePreserved:true,revocationPreserved:true};
 }
 async function listFreshParticipants({tripId:t,epoch}){
  const {h}=await header(t,epoch),g=await get('groups',h.groupId),a=[];
  if(g?.masterParticipates===true)a.push({id:'master',name:'마스터'});
  for(const {data:m} of await rows('members'))if(m.active===true&&m.uid&&memberGroups(m).includes(h.groupId))a.push({id:m.memberId,name:m.name});
  if(new Set(a.map(x=>x.id)).size!==a.length)throw Error('회원 ID 중복');return {people:h.people,rows:a};
 }
 async function provisionFreshRoster({tripId:t,epoch,participants,treasurerId=''}){
  const u=await master(),{h}=await header(t,epoch);
  if(!Array.isArray(participants)||participants.length!==h.people||!participants.length||participants.length>4||new Set(participants).size!==participants.length||treasurerId!==''&&!participants.includes(treasurerId))throw Error('현재 격리 명단 시험은 최대 4명 및 참가 총무만 지원 · 기존 자료 변경 없음');
  const members=await rows('members'),emails={};
  for(const i of participants){if(i==='master'){emails[i]='-';continue;}const a=members.filter(x=>x.data.active===true&&x.data.uid&&x.data.memberId===i&&memberGroups(x.data).includes(h.groupId));if(a.length!==1)throw Error('활성 회원 확인');emails[i]=a[0].id;}
  const b=db.writeBatch(f);
  b.set(ref('planVNextTrips',t,'finance','roster'),{tripId:t,groupId:h.groupId,participants,treasurerId,revision:1,authorityVersion:2,masterUid:u.uid});
  b.set(ref('planVNextTrips',t,'finance','rosterMembers'),{emails});
  await b.commit();return true;
 }
 // Diagnostic only. Ordinary clients cannot issue the trusted close proof.
 async function inspectFreshSettlement({tripId:t,epoch,expectedRevision}){
  const u=await master(),{h,r}=await header(t,epoch);
  if(r.rev!==expectedRevision||r.closed||h.status==='여행완료')throw Error('최신 열린 여행 확인');
  const snapshot=async()=>{
   const [roster,mapping,group,members,marker]=await Promise.all([
    get('planVNextTrips',t,'finance','roster'),get('planVNextTrips',t,'finance','rosterMembers'),
    get('groups',h.groupId),rows('members'),get('system','freshGeneration')]);
   if(!markerMatches(marker,productionFreshMarker(f)??DEMO_MARKER))throw Error('신규 DB 세대 확인');
   const ids=roster?.participants,emails=mapping?.emails;
   if(!Array.isArray(ids)||!ids.length||ids.length!==h.people||new Set(ids).size!==ids.length||roster.tripId!==t||roster.groupId!==h.groupId||roster.masterUid!==u.uid||![2,3].includes(roster.authorityVersion)||!emails||Object.keys(emails).length!==new Set([...ids,...(roster.treasurerId?[roster.treasurerId]:[])]).size)throw Error('검증된 참가자 명단 확인');
   const seen=new Set();
   for(const id of new Set([...ids,...(roster.treasurerId?[roster.treasurerId]:[])])){
    const eligible=members.filter(({data:m})=>m.active===true&&m.memberId===id&&m.uid&&memberGroups(m).includes(h.groupId));
    const m=id==='master'?{uid:u.uid}:eligible[0]?.data;
    if(!m||id!=='master'&&m.uid===u.uid||seen.has(m.uid)|| (id==='master'?(emails[id]!=='-'||ids.includes(id)&&group?.masterParticipates!==true):(eligible.length!==1||eligible[0].id!==emails[id])))throw Error('현재 활성 참가자 권한 확인');
    seen.add(m.uid);
   }
   return {roster,emails,uids:[...seen]};
  };
  const a=await snapshot(),items=Object.fromEntries((await rows('planVNextTrips',t,'items')).map(x=>[x.id,x.data]));
  const x=projectExtras(items),cfg=x.config;
  if(!cfg||cfg.participants.length!==a.roster.participants.length||new Set(cfg.participants).size!==cfg.participants.length||!cfg.participants.every(id=>a.roster.participants.includes(id))||cfg.treasurerId!==a.roster.treasurerId||x.closure?.closed)throw Error('정산 설정 확인');
  const status=settlementStatus({result:x.settlement,unclassifiedCount:x.settlement.unclassified.length});
  const b=await snapshot(),next=await session(),end=await header(t,epoch);
  if(next.uid!==u.uid||next.role!==u.role||end.r.rev!==r.rev||end.r.closed||end.h.scheduleRevision!==h.scheduleRevision||end.h.people!==h.people||end.h.groupId!==h.groupId||end.h.status!==h.status||JSON.stringify(a)!==JSON.stringify(b))throw Error('조회 중 변경 · 다시 확인');
  return {revision:r.rev,participants:cfg.participants.length,total:x.total,unpaid:status.unpaid,cashBalanced:status.cashBalanced,issues:status.issues,arithmeticReady:status.readyToClose,finalizationAllowed:false,closed:false};
 }
 // Normal SDK only prepares a non-secret, non-executable request. The
 // trusted local operator independently reauthenticates and verifies all data.
 async function prepareFreshRosterRequest({tripId:t,epoch,participants,treasurerId='',confirmation}){
  const u=await master(),{h,r}=await header(t,epoch),eligible=await listFreshParticipants({tripId:t,epoch});
  const ids=eligible.rows.map(x=>x.id);
  if(confirmation!=='PROVISION_VERIFIED_ROSTER'||r.closed||h.status==='여행완료'||!Array.isArray(participants)||participants.length!==h.people||!participants.length||participants.length>40||new Set(participants).size!==participants.length||participants.some(x=>!ids.includes(x))||treasurerId!==''&&treasurerId!=='master'&&!ids.includes(treasurerId)||await get('planVNextTrips',t,'finance','roster'))throw Error('실제 참가자·총무 및 최신 여행 확인');
  const next=await master();if(next.uid!==u.uid)throw Error('계정 변경');
  return {command:'provision-roster',request:{tripId:t,epoch,participants:[...participants],treasurerId,confirmation}};
 }
 async function prepareFreshSettlementRequest({tripId:t,epoch,expectedRevision,confirmation,offlineConfirmed}){
  if(confirmation!=='CONFIRM_GROUP_SETTLEMENT'||offlineConfirmed!==true)throw Error('모든 참가자의 미전송 자료 및 실제 입출금 확인');
  const u=await master(),v=await inspectFreshSettlement({tripId:t,epoch,expectedRevision});
  if(!v.arithmeticReady)throw Error('미정산 자료 확인');
  if((await master()).uid!==u.uid)throw Error('계정 변경');
  return {command:'close-settlement',request:{tripId:t,epoch,opId:randomId(),expectedRevision,confirmation,offlineConfirmed:true}};
 }
 async function listFreshDeletionJobs(){
  const u=await master(),out=[];
  for(const {id:t,data:h} of await rows('trips')){
   if(!/^[0-9a-f-]{36}$/.test(h.freshEpoch??''))continue;
   const j=await get('tripDeletionJobs',t);
   if(j?.state==='active'&&j.ownerUid===u.uid&&j.freshEpoch===h.freshEpoch)out.push({tripId:t,epoch:h.freshEpoch,name:h.name,deleted:j.deleted??0});
  }
  if((await master()).uid!==u.uid)throw Error('계정 변경');return out;
 }
 async function prepareFreshDeletionRequest({tripId:t,epoch,tripName,confirmation,secondConfirmation}){
  if(confirmation!=='DELETE_TRIP'||secondConfirmation!=='PERMANENT_DELETE')throw Error('영구삭제 두 번 확인');
  const u=await master(),h=await get('trips',t),j=await get('tripDeletionJobs',t);
  if(!h||! /^[0-9a-f-]{36}$/.test(epoch??'')||h.freshEpoch!==epoch||h.name!==tripName||j&&(j.ownerUid!==u.uid||j.freshEpoch!==epoch||j.state!=='active'))throw Error('현재 여행·이름·삭제 잠금 확인');
  if(!j){const r=await get('planVNextTrips',t);if(r?.schema!=='tripoh-plan-v2')throw Error('신규 DB 확인');}
  if((await master()).uid!==u.uid)throw Error('계정 변경');
  return {command:'delete-trip',request:{tripId:t,epoch,tripName,confirmation,secondConfirmation}};
 }
 async function inspectFreshDeletion({tripId:t,epoch,tripName,confirmation,secondConfirmation}){
  if(confirmation!=='DELETE_TRIP'||secondConfirmation!=='PERMANENT_DELETE')throw Error('삭제 두 번 확인');
  const {h}=await header(t,epoch);if(h.name!==tripName)throw Error('여행 이름 확인');
  // SDK cannot list unknown descendants or inspect other owners' private documents.
  // Never lock or delete until all-path inventory is proven server-side.
  const knownItems=(await rows('planVNextTrips',t,'items')).length;
  return {tripId:t,knownItems,complete:false,locked:false,deleted:0,reason:'서버 전수 인벤토리 검증 필요'};
 }
 return Object.freeze({listFreshShares,publishFreshShare,resumeFreshShare,revokeFreshShare,cleanupRevokedShare,listFreshParticipants,provisionFreshRoster,inspectFreshSettlement,prepareFreshRosterRequest,prepareFreshSettlementRequest,listFreshDeletionJobs,prepareFreshDeletionRequest,inspectFreshDeletion});
}
