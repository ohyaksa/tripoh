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
 const control=stagedControl?createFreshSdkControl({db,f,session}):null;
 const travel=connectFreshIsolatedPlan({db,f,session,randomId,control});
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
  async createGroup(name){await requireMaster();name=String(name??'').trim();if(!name||name.length>80)throw Error('그룹 이름을 확인하세요.');const id=randomId();await db.setDoc(ref('groups',id),{name});return id;},
  async register(input){await requireMaster();const v=memberInput({...input,memberId:randomId(),active:true});await db.runTransaction(f,async tx=>{const r=ref('members',v.email);if((await tx.get(r)).exists())throw Error('이미 등록된 이메일');tx.set(r,{...v,uid:null});});},
  async edit(email,changes){await requireMaster();const r=ref('members',canonicalEmail(email));await db.runTransaction(f,async tx=>{const snap=await tx.get(r);if(!snap.exists())throw Error('회원 없음');const v=snap.data(),ids=changes.groupIds??(changes.groupId!==undefined?[changes.groupId]:memberGroups(v)),primary=ids.includes(v.groupId)?v.groupId:ids[0];const n=memberInput({...v,name:changes.name??v.name,groupId:primary,groupIds:ids,active:changes.active??v.active});tx.update(r,{name:n.name,groupId:n.groupId,groupIds:n.groupIds,active:n.active});});},
  async setMasterParticipation(id,participates){await requireMaster();groupId(id);if(typeof participates!=='boolean')throw Error('그룹 참여 확인');await db.updateDoc(ref('groups',id),{masterParticipates:participates});},
  async setGroupRepresentatives(id,ids){await requireMaster();groupId(id);if(!Array.isArray(ids)||new Set(ids).size!==ids.length)throw Error('그룹대표 확인');ids.forEach(groupId);const rows=await db.getDocsFromServer(db.collection(f,'members'));const candidates=rows.docs.map(x=>x.data()).filter(m=>m.active===true&&memberGroups(m).includes(id));if(ids.some(id=>candidates.filter(m=>m.memberId===id).length!==1))throw Error('해당 그룹의 활성 회원만 지정할 수 있습니다.');await db.updateDoc(ref('groups',id),{representativeMemberIds:ids});},
  async dispose(){identityEpoch++;off();await auth.signOut(a);if(publicInstance)await app.deleteApp(publicInstance);await app.deleteApp(instance);}
 });
 }catch(e){if(publicInstance)await app.deleteApp(publicInstance);await app.deleteApp(instance);throw e;}
}
export function isolatedFreshSdkConfig(){const config={isolatedFresh:true,projectId:PROJECT,databaseId:'(default)',generation:GENERATION};return Object.freeze({...config,connectFresh:()=>createFreshSdkApi(config)});}

// Only the separate G3-011 emulator rules candidate is compatible.
export function isolatedFreshSdkControlConfig(){const config={isolatedFresh:true,projectId:PROJECT,databaseId:'(default)',generation:GENERATION};return Object.freeze({...config,connectFresh:()=>createFreshSdkApi(config,{stagedControl:true})});}
