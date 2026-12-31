import {requireProductionTarget,markerFor,markerMatches,bindProductionFresh} from './g4-target.mjs';
// G3-010 candidate: Firebase modular SDK, emulator only. No production enabling path.
// A later separately approved build must pin its target and origin; never take them from a URL.
import {canonicalEmail,memberInput,memberGroups,representativeIds,randomId} from './core.mjs';
import {createFreshLinks} from './plan-fresh-links.mjs';
import {createFreshSdkControl} from './fresh-sdk-control.mjs';
import {connectFreshIsolatedPlan} from './plan-fresh-entry.mjs';
const PROJECT='demo-tripoh-g2-003',GENERATION='g3-010-fresh',SCHEMA='tripoh-plan-v2';
const marker={projectId:PROJECT,databaseId:'(default)',generation:GENERATION,schema:SCHEMA};
const options={projectId:PROJECT,apiKey:'fake-api-key',authDomain:PROJECT+'.firebaseapp.com'};
export function validateFreshSdkConfig(config,loc){
 if(!config||config.isolatedFresh!==true||config.projectId!==PROJECT||config.databaseId!=='(default)'||config.generation!==GENERATION||loc?.hostname!=='127.0.0.1'||loc?.protocol!=='http:'||!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(loc.origin??''))throw Error('신규 인증 격리 설정 불일치');
 // Explicit allowlist: production apiKey, authDomain, emulator host, URL overrides are never used.
 if(Object.keys(config).some(k=>!['isolatedFresh','projectId','databaseId','generation','connectFresh'].includes(k)))throw Error('허용되지 않은 연결 설정');
 return true;
}
async function browserSdk(){
 const [app,auth,db]=await Promise.all(['app','auth','firestore'].map(x=>import('https://www.gstatic.com/firebasejs/10.14.1/firebase-'+x+'.js')));
 return {app,auth,db};
}
export async function createFreshSdkApi(config,{loc=globalThis.location,sdkLoader=browserSdk,appName='tripoh-fresh-g3010',persistence,stagedControl=false}={}){
 validateFreshSdkConfig(config,loc);
 return createBoundSdkApi({sdkLoader,appName,persistence,stagedControl,pin:null});
}
export async function createProductionFreshSdkApi(config,{loc=globalThis.location,sdkLoader=browserSdk}={}){
 const pin=requireProductionTarget(config,loc); // before SDK import/network
 return createBoundSdkApi({sdkLoader,appName:'tripoh-lite',stagedControl:true,pin});
}
async function createBoundSdkApi({sdkLoader,appName,persistence,stagedControl,pin}){
 const expected=pin?markerFor(pin):marker,opt=pin?pin.firebase:options,project=expected.projectId;
 const {app,auth,db}=await sdkLoader();
 const instance=app.initializeApp(opt,appName);let publicInstance=null;
 try{
 const a=auth.getAuth(instance);
 if(!pin)auth.connectAuthEmulator(a,'http://127.0.0.1:9099',{disableWarnings:true});
 const f=db.getFirestore(instance);if(pin)bindProductionFresh(f,pin);else db.connectFirestoreEmulator(f,'127.0.0.1',8787);
 await auth.setPersistence(a,persistence??auth.browserLocalPersistence);
 let identityEpoch=0;
 const off=auth.onAuthStateChanged(a,()=>{identityEpoch++;});
 const ref=(...p)=>db.doc(f,...p);
 const read=async r=>{const s=await db.getDocFromServer(r);return s.exists()?s.data():null;};
 async function session(){
  const u=a.currentUser,epoch=identityEpoch;
  if(!u?.uid||!u.emailVerified||!u.email)throw Error('Google 로그인 필요');
  const email=canonicalEmail(u.email),claims=(await u.getIdTokenResult()).claims;
  const still=()=>{if(a.currentUser!==u||epoch!==identityEpoch)throw Error('계정 변경');};
  if(claims.firebase?.sign_in_provider!=='google.com'||claims.email_verified!==true||claims.sub!==u.uid||claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project||canonicalEmail(claims.email)!==email)throw Error('Google 인증 확인');
  const generation=await read(ref('system','freshGeneration'));
  if(!markerMatches(generation,expected))throw Error('신규 DB 세대 확인');
  still();
  let master=null;
  try{master=await read(ref('system','master'));}catch(e){if(e.code!=='permission-denied')throw e;}
  still();
  if(master?.uid===u.uid)return {role:'master',email,uid:u.uid,accountingName:String(u.displayName??'').trim().slice(0,80)||'마스터'};
  const member=await db.runTransaction(f,async tx=>{
   const r=ref('members',email),s=await tx.get(r);still();
   if(!s.exists())return null;const m=s.data();
   if(m.email!==email||m.active!==true||!(m.uid===null||m.uid===u.uid)||!memberGroups(m).length)return null;
   if(m.uid===null)tx.update(r,{uid:u.uid});
   return {...m,uid:u.uid,role:'member'};
  });
  still();if(!member)throw Error('등록되지 않았거나 이용이 정지된 사용자입니다.');
  return member;
 }
 const requireMaster=async()=>{const u=await session();if(u.role!=='master')throw Error('마스터만 가능');return u;};
 const groupId=id=>{if(typeof id!=='string'||! /^[a-f0-9]{48}$/.test(id))throw Error('그룹 확인');return id;};
 // Single revision serializes group-name edits across current browser clients.
 // The Rules require the corresponding tick for every create/name change.
 const groupName=v=>{const n=String(v??'').trim();if(!n||n.length>80)throw Error('그룹 이름을 확인하세요.');return n;};
 const normalizedName=v=>groupName(v).normalize('NFKC').toLowerCase();
 const version=s=>{const v=s.exists()?s.data().revision:0;if(!Number.isSafeInteger(v)||v<0||v>=2147483647)throw Error('그룹 변경 버전 확인');return v;};
 const guardRef=g=>ref('groupGuards',g),linkRef=(g,k)=>ref('groupGuards',g,'links',k);
 const emptyGuard=()=>({ready:true,version:1,memberRefCount:0,tripRefCount:0,revision:0,lastLease:'',lastKind:'',lastDelta:0});
 const checkedGuard=d=>{if(!d||d.ready!==true||d.version!==1||['memberRefCount','tripRefCount','revision'].some(k=>!Number.isSafeInteger(d[k])||d[k]<0||d[k]>=2147483647))throw Error('그룹 연결 원장 확인');return d;};
 const step=(d,k,kind,delta)=>{checkedGuard(d);const field=kind==='member'?'memberRefCount':'tripRefCount';const out={...d,[field]:d[field]+delta,revision:d.revision+1,lastLease:k,lastKind:kind,lastDelta:delta};checkedGuard(out);return out;};
 const memberLease=(email,m)=>({kind:'member',target:email,memberId:m,epoch:'',state:'bound'});
 const tripLease=(t,epoch)=>({kind:'trip',target:t,memberId:'',epoch,state:'reserved'});
 const sameLease=(a,b)=>['kind','target','memberId','epoch','state'].every(k=>a?.[k]===b?.[k]);
 async function reserveLink(g,k,value){
  await requireMaster();return db.runTransaction(f,async tx=>{
   const [group,guard,lease]=await Promise.all([tx.get(ref('groups',g)),tx.get(guardRef(g)),tx.get(linkRef(g,k))]);
   if(!group.exists())throw Error('대상 그룹 없음');if(!guard.exists())return false;
   checkedGuard(guard.data());if(lease.exists()){if(!sameLease(lease.data(),value))throw Error('연결 증표 불일치');return true;}
   tx.set(guardRef(g),step(guard.data(),k,value.kind,1));tx.set(linkRef(g,k),value);return true;
  });
 }
 async function releaseLink(g,k,value){
  await requireMaster();return db.runTransaction(f,async tx=>{
   const [guard,lease]=await Promise.all([tx.get(guardRef(g)),tx.get(linkRef(g,k))]);if(!lease.exists())return false;
   if(!guard.exists()||!sameLease(lease.data(),value))throw Error('연결 증표 불일치');
   tx.set(guardRef(g),step(guard.data(),k,value.kind,-1));tx.delete(linkRef(g,k));return true;
  });
 }
 async function cleanupGroupReservations(g){
  await requireMaster();groupId(g);if(!(await db.getDocFromServer(guardRef(g))).exists())throw Error('기존 그룹 원장 미검증');
  const rows=(await db.getDocsFromServer(db.collection(f,'groupGuards',g,'links'))).docs;let released=0;
  for(const row of rows){const d=row.data();try{
   if(d.kind==='member'){const m=await read(ref('members',d.target));if(m&&m.memberId===d.memberId&&memberGroups(m).includes(g))continue;}
   else if(d.kind==='trip'){if(d.state!=='reserved')continue; /* Rules prove both roots absent */}else throw Error('연결 증표 종류');
   if(await releaseLink(g,row.id,d))released++;
  }catch(e){if(e.code!=='permission-denied')throw e;}}
  return released;
 }
 async function changeMembership(email,old,next,changes={}){
  const r=ref('members',email),id=old.memberId,k='m_'+id,previous=memberGroups(old),added=next.filter(g=>!previous.includes(g));
  if(added.length>1)throw Error('한 번에 한 그룹만 추가');
  const v=memberLease(email,id);
  if(added.length)await reserveLink(added[0],k,v);
  const primary=next.includes(old.groupId)?old.groupId:next[0]??'';
  try{await db.runTransaction(f,async tx=>{const snap=await tx.get(r),live=snap.data();
   if(!snap.exists()||live.memberId!==id||JSON.stringify(memberGroups(live))!==JSON.stringify(previous)||live.active!==old.active)throw Error('다른 기기 회원 변경 · 다시 조회');
   tx.update(r,{name:changes.name??live.name,groupId:primary,groupIds:next,active:changes.active??live.active});
  });}catch(e){if(added.length)try{await releaseLink(added[0],k,v);}catch{}throw e;}
  for(const g of previous.filter(g=>!next.includes(g)))try{await releaseLink(g,k,v);}catch(e){throw Error('소속 변경 완료 · 미완료 연결 정리 필요');}
  return {...old,...changes,groupId:primary,groupIds:next};
 }
 async function editMembership(email,changes){
  await requireMaster();email=canonicalEmail(email);let old=await read(ref('members',email));if(!old)throw Error('회원 없음');
  const ids=changes.groupIds??(changes.groupId!==undefined?[changes.groupId]:memberGroups(old)),active=changes.active??old.active,name=String(changes.name??old.name).trim();
  if(ids.length)memberInput({...old,name,groupId:ids.includes(old.groupId)?old.groupId:ids[0],groupIds:ids,active});
  else if(active||!name||name.length>80)throw Error('이용 정지 후 소속을 해제하세요.');
  for(const g of ids)if(!await read(ref('groups',g)))throw Error('대상 그룹 없음');
  // Add before removing whenever possible; at eight groups free one slot first.
  let next=memberGroups(old);
  try{
   for(const g of ids.filter(g=>!next.includes(g))){
    if(next.length===8){const drop=next.find(x=>!ids.includes(x));next=next.filter(x=>x!==drop);old=await changeMembership(email,old,next);}
    next=[...next,g];old=await changeMembership(email,old,next);
   }
   return await changeMembership(email,old,ids,{name,active});
  }catch(e){throw Error((e?.message??e)+' · 목록 새로고침 후 재시도');}
 }
 async function registerMembership(input){
  await requireMaster();const v=memberInput({...input,memberId:randomId(),active:true}),ids=memberGroups(v),r=ref('members',v.email),first=v.groupId,lease=memberLease(v.email,v.memberId);
  if(await read(r))throw Error('이미 등록된 이메일');
  for(const g of ids)if(!await read(ref('groups',g)))throw Error('대상 그룹 없음');
  await reserveLink(first,'m_'+v.memberId,lease);
  const initial={...v,groupId:first,groupIds:[first],uid:null};
  try{await db.runTransaction(f,async tx=>{if((await tx.get(r)).exists())throw Error('이미 등록된 이메일');tx.set(r,initial);});}
  catch(e){try{await releaseLink(first,'m_'+v.memberId,lease);}catch{}throw e;}
  if(ids.length>1)await editMembership(v.email,{groupIds:ids});
 }
 async function writeGroupName(name,id=null,expected=null){
  const u=await requireMaster();name=groupName(name);if(id!==null)groupId(id);
  const target=id??randomId(),lock=ref('system','groupNameRevision'),r=ref('groups',target);
  for(let i=0;i<4;i++){
   const old=version(await db.getDocFromServer(lock));
   const groups=(await db.getDocsFromServer(db.collection(f,'groups'))).docs;
   if(groups.some(g=>g.id!==target&&normalizedName(g.data().name)===normalizedName(name)))throw Error('이미 등록된 그룹 이름입니다.');
   if((await requireMaster()).uid!==u.uid)throw Error('계정 변경');
   const done=await db.runTransaction(f,async tx=>{
    const [v,g]=await Promise.all([tx.get(lock),tx.get(r)]);
    if(version(v)!==old)return false;
    if(id!==null&&(!g.exists()||g.data().name!==expected))throw Error('그룹 이름 변경 · 다시 조회하세요.');
    if(id===null&&g.exists())throw Error('그룹 ID 중복');
    if(id!==null&&g.data().name===name)return true;
    if((await requireMaster()).uid!==u.uid)throw Error('계정 변경');
    tx.set(lock,{revision:old+1});
    if(id===null){tx.set(r,{name});tx.set(guardRef(target),emptyGuard());}else tx.update(r,{name});
    return true;
   });if(done)return target;
  }throw Error('다른 그룹 변경이 진행되었습니다. 다시 시도하세요.');
 }
 async function inspectGroupDeletion(id){
  const u=await requireMaster();groupId(id);
  const [g,m,t,guard]=await Promise.all([db.getDocFromServer(ref('groups',id)),db.getDocsFromServer(db.collection(f,'members')),db.getDocsFromServer(db.collection(f,'trips')),db.getDocFromServer(guardRef(id))]);
  if(!g.exists()||(await requireMaster()).uid!==u.uid)throw Error('그룹 또는 권한 변경');
  const members=m.docs.filter(x=>x.data().groupId===id||memberGroups(x.data()).includes(id)).length;
  const trips=t.docs.filter(x=>x.data().groupId===id).length;
  const hasRepresentative=representativeIds(g.data()).length>0,masterParticipates=g.data().masterParticipates===true;
  const ready=guard.exists(),ledger=ready&&guard.data().ready===true?checkedGuard(guard.data()):null,requestReady=members===0&&trips===0&&!hasRepresentative&&!masterParticipates;
  return {id,name:g.data().name,members,trips,hasRepresentative,masterParticipates,ready,ledger,requestReady,directReady:requestReady&&!!ledger&&ledger.memberRefCount===0&&ledger.tripRefCount===0};
 }

 const control=stagedControl?createFreshSdkControl({db,f,session}):null;
 const travel=connectFreshIsolatedPlan({db,f,session,randomId,control,groupLinks:stagedControl?{reserve:async(g,t,e)=>reserveLink(g,'t_'+t,tripLease(t,e)),bind:(batch,g,t)=>batch.update(linkRef(g,'t_'+t),{state:'bound'}),release:(g,t,e)=>releaseLink(g,'t_'+t,tripLease(t,e))}:null});
 let freshPublic;
 if(stagedControl){
  // Capabilities must use a separate unauthenticated SDK instance, even when
  // another TripOh tab is signed in. No private member API is exposed here.
  publicInstance=app.initializeApp(opt,appName+'-public');
  const pa=auth.getAuth(publicInstance);if(!pin)auth.connectAuthEmulator(pa,'http://127.0.0.1:9099',{disableWarnings:true});
  await auth.setPersistence(pa,auth.inMemoryPersistence);
  const pf=db.getFirestore(publicInstance);if(pin)bindProductionFresh(pf,pin);else db.connectFirestoreEmulator(pf,'127.0.0.1',8787);
  const links=createFreshLinks({db,f:pf,session:async()=>({role:'guest'})});
  freshPublic=Object.freeze(Object.fromEntries(['readSharedTrip','readSharedPhoto','readGuestInvite','listGuestMenus','acceptGuestInvite','saveGuestOrder'].map(k=>[k,links[k]])));
 }
 return Object.freeze({
  travel, ...(freshPublic?{freshPublic}:{}), session, watch:cb=>auth.onAuthStateChanged(a,cb),
  login:()=>auth.signInWithPopup(a,new auth.GoogleAuthProvider()),
  logout:async()=>{identityEpoch++;await auth.signOut(a);},
  async groups(){const u=await session();let rows;
   if(u.role==='master')rows=(await db.getDocsFromServer(db.collection(f,'groups'))).docs;
   else rows=await Promise.all(memberGroups(u).map(id=>db.getDocFromServer(ref('groups',id))));
   const after=await session();if(after.uid!==u.uid||after.role!==u.role||JSON.stringify(memberGroups(after))!==JSON.stringify(memberGroups(u)))throw Error('권한 변경');
   return rows.filter(x=>x.exists()).map(x=>({id:x.id,name:x.data().name,representativeMemberIds:representativeIds(x.data()),masterParticipates:x.data().masterParticipates===true}));
  },
  async list(){const u=await session();if(u.role!=='master')throw Error('마스터만 가능');const rows=(await db.getDocsFromServer(db.collection(f,'members'))).docs;const after=await session();if(after.uid!==u.uid||after.role!=='master')throw Error('권한 변경');return rows.map(x=>x.data());},
  async createGroup(name){if(stagedControl)return writeGroupName(name);await requireMaster();name=groupName(name);const id=randomId();await db.setDoc(ref('groups',id),{name});return id;},
  ...(stagedControl?{
   renameGroup:(id,name,expected)=>writeGroupName(name,id,expected),
   inspectGroupDeletion,cleanupGroupReservations,
   async groupGuardSummary(){const u=await requireMaster(),rows=(await db.getDocsFromServer(db.collection(f,'groupGuards'))).docs;if((await requireMaster()).uid!==u.uid)throw Error('계정 변경');return rows.map(x=>({id:x.id,ready:x.data().ready===true,members:x.data().memberRefCount,trips:x.data().tripRefCount}));},
   async deleteGroup({groupId:id,groupName:name,confirmation,secondConfirmation}){
    if(confirmation!=='DELETE_GROUP'||secondConfirmation!=='PERMANENT_DELETE')throw Error('그룹 영구삭제 두 번 확인');
    const u=await requireMaster(),check=await inspectGroupDeletion(id);if(!check.directReady||check.name!==name)throw Error('연결 자료 또는 기존 그룹 원장 확인');
    const r=ref('groups',id),g=guardRef(id),l=ref('system','groupNameRevision'),retired=ref('groupRetired',id);
    await db.runTransaction(f,async tx=>{
     const [row,guard,lock,tomb]=await Promise.all([tx.get(r),tx.get(g),tx.get(l),tx.get(retired)]);
     if(!row.exists()||!guard.exists()||tomb.exists()||row.data().name!==name||representativeIds(row.data()).length||row.data().masterParticipates===true)throw Error('그룹 변경');
     const d=checkedGuard(guard.data());if(d.memberRefCount||d.tripRefCount)throw Error('연결 자료 존재');
     if((await requireMaster()).uid!==u.uid)throw Error('계정 변경');
     tx.delete(r);tx.delete(g);tx.set(retired,{retired:true});tx.set(l,{revision:version(lock)+1});
    });return {deleted:true,groupId:id};
   },
   async prepareGroupDeletionRequest({groupId:id,groupName:name,confirmation,secondConfirmation}){
    if(confirmation!=='DELETE_GROUP'||secondConfirmation!=='PERMANENT_DELETE')throw Error('그룹 영구삭제 두 번 확인');
    const v=await inspectGroupDeletion(id);if(!v.requestReady||v.name!==name)throw Error('회원·여행 연결 또는 이름 변경 확인');
    return {command:'delete-group',request:{groupId:id,groupName:name,generation:expected.generation,confirmation,secondConfirmation}};
   },
   async detachInactiveMember(email){
    await requireMaster();const x=await read(ref('members',canonicalEmail(email)));if(!x||x.active!==false)throw Error('이용 정지 회원만 소속 해제 가능');await editMembership(email,{groupIds:[],active:false});
   }
  }:{}),
  async register(input){if(stagedControl)return registerMembership(input);await requireMaster();const v=memberInput({...input,memberId:randomId(),active:true});await db.runTransaction(f,async tx=>{const r=ref('members',v.email);if((await tx.get(r)).exists())throw Error('이미 등록된 이메일');tx.set(r,{...v,uid:null});});},
  async edit(email,changes){if(stagedControl)return editMembership(email,changes);await requireMaster();const r=ref('members',canonicalEmail(email));await db.runTransaction(f,async tx=>{const snap=await tx.get(r);if(!snap.exists())throw Error('회원 없음');const v=snap.data(),ids=changes.groupIds??(changes.groupId!==undefined?[changes.groupId]:memberGroups(v)),primary=ids.includes(v.groupId)?v.groupId:ids[0];const n=memberInput({...v,name:changes.name??v.name,groupId:primary,groupIds:ids,active:changes.active??v.active});tx.update(r,{name:n.name,groupId:n.groupId,groupIds:n.groupIds,active:n.active});});},
  async setMasterParticipation(id,participates){await requireMaster();groupId(id);if(typeof participates!=='boolean')throw Error('그룹 참여 확인');await db.updateDoc(ref('groups',id),{masterParticipates:participates});},
  async setGroupRepresentatives(id,ids){await requireMaster();groupId(id);if(!Array.isArray(ids)||new Set(ids).size!==ids.length)throw Error('그룹대표 확인');ids.forEach(groupId);const rows=await db.getDocsFromServer(db.collection(f,'members'));const candidates=rows.docs.map(x=>x.data()).filter(m=>m.active===true&&memberGroups(m).includes(id));if(ids.some(id=>candidates.filter(m=>m.memberId===id).length!==1))throw Error('해당 그룹의 활성 회원만 지정할 수 있습니다.');await db.updateDoc(ref('groups',id),{representativeMemberIds:ids});},
  async dispose(){identityEpoch++;off();await auth.signOut(a);if(publicInstance)await app.deleteApp(publicInstance);await app.deleteApp(instance);}
 });
 }catch(e){if(publicInstance)await app.deleteApp(publicInstance);await app.deleteApp(instance);throw e;}
}
export function isolatedFreshSdkConfig(){const config={isolatedFresh:true,projectId:PROJECT,databaseId:'(default)',generation:GENERATION};return Object.freeze({...config,connectFresh:()=>createFreshSdkApi(config)});}

// Only the separate G3-011 emulator rules candidate is compatible.
export function isolatedFreshSdkControlConfig(){const config={isolatedFresh:true,projectId:PROJECT,databaseId:'(default)',generation:GENERATION};return Object.freeze({...config,connectFresh:()=>createFreshSdkApi(config,{stagedControl:true})});}
