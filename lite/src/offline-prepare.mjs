// V45.3: Server-verified preparation, local IndexedDB only.
import {beginOfflineDeviceSession,prepareActiveOfflineSnapshot,forgetActiveOfflineSnapshot} from './offline-store.mjs';
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const denied=message=>Object.assign(Error(message),{offlineDenied:true});
export function createOfflinePreparation({api,projectId}){
 let generation=null,epoch=0,busy=false;
 const enabled=validId(projectId);
 async function reset(){
  const n=++epoch;generation=null;
  if(!enabled)return false;
  try{const g=await beginOfflineDeviceSession();if(n===epoch)generation=g;return n===epoch;}catch{return false;}
 }
 async function prepare(kind,active,load){
  check(enabled&&generation,'기기 저장 준비가 되지 않았습니다.');
  check(!busy,'기존 다운로드가 진행 중입니다.');
  const n=epoch,g=generation;busy=true;
  try{
   const {scope,data}=await load();
   check(n===epoch&&generation===g&&active(),'사용자 또는 여행이 변경되었습니다. 다시 확인하세요.');
   const now=Date.now();
   return await prepareActiveOfflineSnapshot({scope,now,authorizedAt:now,serverAuthorized:true,guestAccepted:kind==='guest',data},g);
  }catch(e){
   if(n===epoch&&(e?.code==='permission-denied'||e?.code==='unauthenticated'||e?.offlineDenied===true))await reset();
   throw e;
  }finally{busy=false;}
 }
 return {
  enabled,reset,
  async forget(){epoch++;generation=null;if(enabled)await forgetActiveOfflineSnapshot();},
  async member(uid,tripId,active=()=>true){
   check(validId(uid)&&validId(tripId),'회원 또는 여행 확인 필요');
   return prepare('member',active,async()=>{
    const who=await api.session();
    if(who.uid!==uid)throw denied('로그인 사용자가 변경되었습니다.');
    const [v,extras,notes]=await Promise.all([api.travel.getTrip(tripId),api.extras.load(tripId),api.guideNotes.list(tripId)]);
    if(v.trip.id!==tripId||v.trip.archived===true)throw denied('활성 여행 권한 확인 필요');
    const schedules=v.schedules.filter(s=>s.archived!==true),photos=[];
    for(const s of schedules){
     check(active(),'여행이 변경되었습니다.');
     for(const p of await api.media.list(tripId,s.id,false))photos.push({image:p.image,caption:s.place});
     if(photos.length>100)throw Error('현재 오프라인 사진 한도 100장을 초과합니다. 온라인에서 확인하세요.');
    }
    const after=await api.session();
    if(after.uid!==uid)throw denied('로그인 사용자가 변경되었습니다.');
    // Check trip access again after the potentially lengthy download.
    const fresh=await api.travel.getTrip(tripId);
    if(fresh.trip.id!==tripId||fresh.trip.archived===true)throw denied('여행 권한이 변경되었습니다.');
    return {scope:{projectId,kind:'member',localId:uid,tripId},data:{trip:v.trip,schedules,notices:extras.notices??[],notes,photos}};
   });
  },
  async guest(inviteKey,active=()=>true){
   return prepare('guest',active,async()=>{
    const g=await api.guests.load(inviteKey);
    if(!g?.active||!g.acceptedAt)throw denied('초대를 수락한 참가자만 저장할 수 있습니다.');
    const manifest=await api.readShare(g.shareToken);
    if(!manifest?.active||manifest.schema!==2)throw denied('공유 권한 확인 필요');
    const [notes,photos]=await Promise.all([api.readGuideNotes(g.shareToken),api.readPhotos(g.shareToken,manifest)]);
    const after=await api.guests.load(inviteKey);
    if(!after?.active||!after.acceptedAt||after.shareToken!==g.shareToken||after.participantId!==g.participantId)throw denied('초대 권한이 변경되었습니다.');
    const final=await api.readShare(g.shareToken);
    if(!final?.active||final.schema!==2||['photoKeys','trip','schedules','notices'].some(k=>JSON.stringify(final[k])!==JSON.stringify(manifest[k])))throw denied('공유 자료가 변경되었습니다. 다시 다운로드하세요.');
    // Explicit public projection only. No bearer tokens, guest identifiers or private fields.
    const schedules=manifest.schedules.map(s=>({day:s.day,time:s.time,place:s.place,category:s.category}));
    return {scope:{projectId,kind:'guest',localId:crypto.randomUUID(),tripId:crypto.randomUUID()},data:{trip:manifest.trip,schedules,notices:manifest.notices,notes:notes.filter(n=>n.published===true),photos}};
   });
  }
 };
}
export function mountOfflinePreparation(root,load,{active=()=>true}={}){
 const box=document.createElement('details');box.className='offline-preparation';root.append(box);
 const summary=document.createElement('summary');summary.textContent='PWA 오프라인 여행 자료';box.append(summary);
 const help=document.createElement('p');help.textContent='인터넷에 연결된 상태에서 자료를 준비합니다. 기기 잠금을 사용하세요. 한 개의 여행을 선택할 수 있으며, 온라인에서 다시 접속하면 권한 확인 후 다시 준비해야 합니다. 일정 사진은 현재 최대 100장입니다.';box.append(help);
 const button=document.createElement('button');button.type='button';button.textContent='이 여행 오프라인 저장';box.append(button);
 const status=document.createElement('small');status.setAttribute('role','status');box.append(status);
 button.onclick=async()=>{
  if(!active()||!confirm('기기의 활성 오프라인 여행 자료를 교체합니다. 화면 잠금이 해제된 기기에서는 다른 사람이 열람할 수 있습니다. 저장할까요?'))return;
  button.disabled=true;status.textContent='서버 권한 확인 및 여행 자료 다운로드 중…';
  try{const value=await load();if(active())status.textContent='기기 여행 자료 저장 완료 · '+new Date(value.expiresAt).toLocaleString('ko-KR')+'까지 이용 · 앱 기본 화면 준비도 확인하세요.';}
  catch(e){if(active())status.textContent='오프라인 저장 실패 · '+(e?.message??String(e));}
  finally{button.disabled=false;}
 };
 return box;
}
