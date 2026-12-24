import {localRows} from './route-time.mjs';
import {routeText} from './route-plan.mjs';
// V45.3: Server-verified preparation, local IndexedDB only.
import {beginOfflineDeviceSession,prepareActiveOfflineSnapshot,forgetActiveOfflineSnapshot,pendingOfflineSelection,renewActiveOfflineSnapshot,inspectMemberOfflineStorage,removeMemberOfflineStorage} from './offline-store.mjs?online=v46-8';
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const denied=message=>Object.assign(Error(message),{offlineDenied:true});
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(x=>x.toString(16).padStart(2,'0')).join('');
// Non-bearer participant ID only, never hash/store the invite or share token itself.
const binding=async g=>{check(validId(g.participantId),'초대 참가자 식별 확인');return digest(['tripoh-guest-v1',g.participantId]);};
const manifestVersion=m=>JSON.stringify([m.trip,m.schedules,m.notices,m.photoKeys??[],m.updatedAt?.seconds??null,m.updatedAt?.nanoseconds??null]);
const version=async (m,notes,photos)=>digest(['guest-v2',manifestVersion(m),photos.map(p=>({image:p.image,caption:p.caption??''})),notes.filter(n=>n.published===true).map(n=>({id:n.id,memo:n.memo,photos:n.photos,rev:n.rev,checked:n.checked})).sort((a,b)=>String(a.id).localeCompare(String(b.id)))]);
export function createOfflinePreparation({api,projectId}){
 let generation=null,epoch=0,busy=false;
 const enabled=validId(projectId);
 async function reset({preserve=false}={}){
  const n=++epoch;generation=null;
  if(!enabled)return false;
  try{const g=await beginOfflineDeviceSession({preserve});if(n===epoch)generation=g;return n===epoch;}catch{return false;}
 }
 async function prepare(kind,active,load){
  check(enabled&&generation,'기기 저장 준비가 되지 않았습니다.');
  check(!busy,'기존 다운로드가 진행 중입니다.');
  const n=epoch,g=generation;busy=true;
  try{
   const {scope,data,guestBinding,guestVersion}=await load();
   check(n===epoch&&generation===g&&active(),'사용자 또는 여행이 변경되었습니다. 다시 확인하세요.');
   const now=Date.now();
   return await prepareActiveOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,guestAccepted:kind==='guest',data,guestBinding,guestVersion},g);
  }catch(e){
   if(n===epoch&&(e?.code==='permission-denied'||e?.code==='unauthenticated'||e?.offlineDenied===true))await reset();
   throw e;
  }finally{busy=false;}
 }
 return {
  enabled,reset,
  async storageInfo(uid,active=()=>true){check(enabled&&generation&&validId(uid),'기기 저장 범위 확인');const n=epoch,g=generation;const u=await api.session();check(u.uid===uid&&n===epoch&&g===generation&&active(),'사용자 변경');const result=await inspectMemberOfflineStorage({generation:g,projectId,uid});check(n===epoch&&g===generation&&active(),'사용자 변경');return result;},
  async removeSavedTravel(uid,expected,active=()=>true){check(enabled&&generation&&validId(uid)&&!busy,'기기 저장 상태 확인');const n=epoch,g=generation;busy=true;try{const u=await api.session();check(u.uid===uid&&n===epoch&&g===generation&&active(),'사용자 변경');return await removeMemberOfflineStorage({generation:g,projectId,uid,tripId:expected.tripId,downloadedAt:expected.downloadedAt});}finally{busy=false;}},
  async signedOut(){if(!generation)return;const n=epoch;const p=await pendingOfflineSelection(generation);if(n===epoch&&p?.scope.kind==='member')await reset();},
  async resumeMember(uid,active=()=>true){
   if(!enabled||!generation||!validId(uid))return {ok:false};
   const n=epoch,g=generation;
   const pending=await pendingOfflineSelection(g);
   if(!pending)return {ok:false};
   const s=pending.scope;
   if(s.projectId!==projectId||s.kind!=='member'||s.localId!==uid){if(n===epoch)await reset();return {ok:false};}
   try{
    const who=await api.session();if(who.uid!==uid)throw denied('로그인 사용자가 변경되었습니다.');
    const trip=await (api.travel.getTripAccess?api.travel.getTripAccess(s.tripId):api.travel.getTrip(s.tripId).then(v=>v.trip));if(trip.id!==s.tripId||trip.archived===true)throw denied('여행 권한 확인 필요');
    if(n!==epoch||g!==generation||!active())return {ok:false};
    const memberNoteInput=api.guideNotes?.offlineWriteAllowed?await api.guideNotes.offlineWriteAllowed(s.tripId,uid):false;
    if(n!==epoch||g!==generation||!active())return {ok:false};
    return await renewActiveOfflineSnapshot({generation:g,scope:s,now:Date.now(),routeRevision:trip.route?.revision??null,memberNoteInput,memberExpenseInput:trip.status!=='여행완료'&&['master','member'].includes(who.role)});
   }catch(e){if(n===epoch&&(e?.code==='permission-denied'||e?.code==='unauthenticated'||e?.offlineDenied===true))await reset();return {ok:false};}
  },
  async resumeGuest(inviteKey,active=()=>true){
   if(!enabled||!generation)return {ok:false};
   const n=epoch,generationAtStart=generation;
   const pending=await pendingOfflineSelection(generationAtStart);
   if(!pending)return {ok:false};
   if(pending.scope.projectId!==projectId||pending.scope.kind!=='guest'||!pending.guestBinding){if(n===epoch)await reset();return {ok:false};}
   try{
    const g=await api.guests.load(inviteKey);
    if(!g.active||!g.acceptedAt||await binding(g)!==pending.guestBinding)throw denied('초대 참가자가 변경되었습니다.');
    const m=await api.readShare(g.shareToken);if(!m?.active||m.schema!==2)throw denied('공유 권한 확인 필요');
    const [notes,photos]=await Promise.all([api.readGuideNotes(g.shareToken),(m.photoKeys??[]).length?api.readPhotos(g.shareToken,m):Promise.resolve([])]),v=await version(m,notes,photos);
    const after=await api.guests.load(inviteKey);if(!after.active||!after.acceptedAt||after.shareToken!==g.shareToken||after.participantId!==g.participantId)throw denied('초대 권한 변경');
    const latest=await api.readShare(g.shareToken);if(!latest?.active||latest.schema!==2||manifestVersion(latest)!==manifestVersion(m))throw denied('공유 자료가 변경되었습니다. 다시 준비하세요.');
    if(n!==epoch||generationAtStart!==generation||!active())return {ok:false};
    if(v!==pending.guestVersion){await reset();return {ok:false,reason:'changed'};}
    return await renewActiveOfflineSnapshot({generation:generationAtStart,scope:pending.scope,now:Date.now(),guestBinding:pending.guestBinding,guestVersion:v});
   }catch(e){if(n===epoch&&(e?.code==='permission-denied'||e?.code==='unauthenticated'||e?.offlineDenied===true))await reset();return {ok:false};}
  },
  async forget(){epoch++;generation=null;if(enabled)await forgetActiveOfflineSnapshot();},
  async member(uid,tripId,active=()=>true){
   check(validId(uid)&&validId(tripId),'회원 또는 여행 확인 필요');
   return prepare('member',active,async()=>{
    const who=await api.session();
    if(who.uid!==uid)throw denied('로그인 사용자가 변경되었습니다.');
    const [v,extras,notes]=await Promise.all([api.travel.getOfflineTrip?api.travel.getOfflineTrip(tripId):api.travel.getTrip(tripId),api.extras.loadOfflineNotices?api.extras.loadOfflineNotices(tripId):api.extras.load(tripId),api.guideNotes.list(tripId)]);
    if(v.trip.id!==tripId||v.trip.archived===true)throw denied('활성 여행 권한 확인 필요');
    const schedules=(v.plan?localRows(v.trip,v.plan,v.schedules):v.schedules).filter(s=>s.archived!==true),photos=[];
    for(const s of schedules){
     check(active(),'여행이 변경되었습니다.');
     for(const p of await api.media.list(tripId,s.id,false))photos.push({image:p.image,caption:s.place});
     if(photos.length>100)throw Error('현재 오프라인 사진 한도 100장을 초과합니다. 온라인에서 확인하세요.');
    }
    const after=await api.session();
    if(after.uid!==uid)throw denied('로그인 사용자가 변경되었습니다.');
    // Check trip access again after the potentially lengthy download.
    const fresh=api.travel.getTripAccess?await api.travel.getTripAccess(tripId):(await api.travel.getTrip(tripId)).trip;
    if(fresh.routeWrite!==v.trip.routeWrite)throw denied('오프라인 준비 중 경로 변경 · 다시 준비하세요.');
    if(fresh.id!==tripId||fresh.archived===true)throw denied('여행 권한이 변경되었습니다.');
    const noteInput=api.guideNotes?.offlineWriteAllowed?await api.guideNotes.offlineWriteAllowed(tripId,uid):false;
    return {scope:{projectId,kind:'member',localId:uid,tripId},data:{trip:v.plan?{...v.trip,routeText:routeText(v.plan),routeRevision:v.trip.route.revision}:v.trip,schedules,serviceSummaries:v.serviceSummaries??[],notices:extras.notices??[],notes,photos,noteInput,expenseInput:fresh.status!=='여행완료'&&['master','member'].includes(after.role)}};
   });
  },
  async guest(inviteKey,active=()=>true){
   return prepare('guest',active,async()=>{
    const g=await api.guests.load(inviteKey);
    if(!g?.active||!g.acceptedAt)throw denied('초대를 수락한 참가자만 저장할 수 있습니다.');
    const manifest=await api.readShare(g.shareToken);
    if(!manifest?.active||manifest.schema!==2)throw denied('공유 권한 확인 필요');
    const [notes,photos]=await Promise.all([api.readGuideNotes(g.shareToken),(manifest.photoKeys??[]).length?api.readPhotos(g.shareToken,manifest):Promise.resolve([])]);
    const after=await api.guests.load(inviteKey);
    if(!after?.active||!after.acceptedAt||after.shareToken!==g.shareToken||after.participantId!==g.participantId)throw denied('초대 권한이 변경되었습니다.');
    const final=await api.readShare(g.shareToken);
    if(!final?.active||final.schema!==2||manifestVersion(final)!==manifestVersion(manifest))throw denied('공유 자료가 변경되었습니다. 다시 다운로드하세요.');
    // Explicit public projection only. No bearer tokens, guest identifiers or private fields.
    const schedules=manifest.schedules.map(s=>({day:s.day,time:s.time,place:s.place,category:s.category}));
    return {scope:{projectId,kind:'guest',localId:crypto.randomUUID(),tripId:crypto.randomUUID()},guestBinding:await binding(g),guestVersion:await version(manifest,notes,photos),data:{trip:manifest.trip,schedules,notices:manifest.notices,notes:notes.filter(n=>n.published===true),photos}};
   });
  }
 };
}
export function mountOfflinePreparation(root,load,{active=()=>true}={}){
 const box=document.createElement('details');box.className='offline-preparation';root.append(box);
 const summary=document.createElement('summary');summary.textContent='PWA 오프라인 여행 자료';box.append(summary);
 const help=document.createElement('p');help.textContent='인터넷에 연결된 상태에서 자료를 준비합니다. 기기 잠금을 사용하세요. 한 개의 여행을 선택할 수 있습니다. 동일 사용자의 재접속 시 권한을 다시 확인합니다. 변경된 자료는 다시 저장하세요. 일정 사진은 현재 최대 100장입니다. 저장할 때 필요한 일정·공지·메모·사진만 조회합니다. 사진 변경은 서버에서 다시 확인합니다.';box.append(help);
 const button=document.createElement('button');button.type='button';button.textContent='이 여행 오프라인 저장';box.append(button);
 const status=document.createElement('small');status.setAttribute('role','status');box.append(status);
 button.onclick=async()=>{
  if(!active()||!confirm('기기의 활성 오프라인 여행 자료를 교체합니다. 화면 잠금이 해제된 기기에서는 다른 사람이 열람할 수 있습니다. 저장할까요?'))return;
  button.disabled=true;status.textContent='서버 권한 확인 및 여행 자료 다운로드 중…';
  try{const value=await load();if(active())status.textContent='기기 여행 자료 저장 완료 · '+(Number.isFinite(value.payloadBytes)?'자료 약 '+(value.payloadBytes/1048576).toFixed(2)+'MiB · ':'')+new Date(value.expiresAt).toLocaleString('ko-KR')+'까지 이용 · 앱 기본 화면 준비도 확인하세요.';}
  catch(e){if(active())status.textContent='오프라인 저장 실패 · '+(e?.message??String(e));}
  finally{button.disabled=false;}
 };
 return box;
}

