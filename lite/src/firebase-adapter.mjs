import {executeFirebaseTripDelete} from './firebase-trip-delete.mjs';
import {createGroupAccountingStore} from './group-accounting-store.mjs';
import {createGuideNotes} from './guide-notes.mjs';
import {createCoreRestoreStore,createFullRestoreStore} from './restore-store.mjs';
import {createBackupStore} from './backup-store.mjs';
import {createShareStore} from './share-store.mjs';
import {createGuestStore} from './guest-store.mjs';
import {createMenuStore} from './menu-store.mjs';
import {createMediaStore} from './media-store.mjs';
import {createTripExtras} from './trip-extras.mjs?online=v46-8';
import {createTravelStore} from './travel-store.mjs?online=v46-8';
import {canonicalEmail,memberInput,memberGroups,representativeIds,randomId,validToken,checkConfig} from './core.mjs';
// No project is configured by this package. Pin known modular SDK, not a claim of latest.
export async function connect(config){
  checkConfig(config);
  const [app,auth,db]=await Promise.all(['app','auth','firestore'].map(x=>import(`https://www.gstatic.com/firebasejs/10.14.1/firebase-${x}.js`)));
  const instance=app.initializeApp(config,'tripoh-lite');const a=auth.getAuth(instance), f=db.getFirestore(instance);
  await auth.setPersistence(a,auth.browserLocalPersistence);
  const ref=(...p)=>db.doc(f,...p);const from=async r=>{const s=await db.getDocFromServer(r);return s.exists()?s.data():null;};
  const own=()=>{const u=a.currentUser;if(!u||!u.emailVerified||!u.email)throw Error('Google 로그인 필요');return u;};
  async function session(){
    const u=own(), email=canonicalEmail(u.email);const claims=(await u.getIdTokenResult()).claims;
    if(claims.firebase?.sign_in_provider!=='google.com')throw Error('Google 로그인만 허용');
    try{const m=await from(ref('system','master'));if(m?.uid===u.uid)return {role:'master',email,uid:u.uid,accountingName:String(u.displayName??'').trim().slice(0,80)||'마스터'};}catch(e){if(e.code!=='permission-denied')throw e;}
    const mref=ref('members',email);
    const m=await db.runTransaction(f,async tx=>{const s=await tx.get(mref);if(!s.exists())return null;const v=s.data();if(!v.active||v.uid&&v.uid!==u.uid)return null;if(v.uid===null)tx.update(mref,{uid:u.uid});return {...v,uid:u.uid};});
    if(!m)throw Error('등록되지 않았거나 이용이 정지된 사용자입니다.');
    return {...m,role:'member'};
  }
  async function requireMaster(){if((await session()).role!=='master')throw Error('마스터만 가능');}
  const guests=createGuestStore({db,f,session,randomId});
  return {
    async permanentDeleteCandidate(tripId,confirmFirst,confirmSecond){
      const m=await session();
      return executeFirebaseTripDelete({tripId,role:m.role,online:navigator.onLine,confirmFirst,confirmSecond},
        {db,f,session,projectId:config.projectId,idToken:()=>own().getIdToken(),linkedOnly:true});
    },
    guests,guideNotes:createGuideNotes({db,f,session}),
    restore:createCoreRestoreStore({db,f,session,randomId}),fullRestore:createFullRestoreStore({db,f,session,randomId}),
    backup:createBackupStore({db,f,session}),
    menus:createMenuStore({db,f,session,randomId,guests}),
    media:createMediaStore({db,f,session}),
    extras:createTripExtras({db,f,session,randomId}),
    travel:createTravelStore({db,f,session,randomId}),
    accounting:createGroupAccountingStore({db,f,session,randomId}),
    watch: cb=>auth.onAuthStateChanged(a,cb),
    login:()=>auth.signInWithPopup(a,new auth.GoogleAuthProvider()),logout:()=>auth.signOut(a),session,
    async groups(){const u=await session();if(u.role==='master')return (await db.getDocsFromServer(db.collection(f,'groups'))).docs.map(x=>({id:x.id,name:x.data().name,representativeMemberIds:representativeIds(x.data()),masterParticipates:x.data().masterParticipates===true}));const rows=await Promise.all(memberGroups(u).map(id=>db.getDocFromServer(ref('groups',id))));return rows.filter(x=>x.exists()).map(x=>({id:x.id,name:x.data().name,representativeMemberIds:representativeIds(x.data()),masterParticipates:x.data().masterParticipates===true}));},
    async setMasterParticipation(groupId,participates){await requireMaster();if(!/^[a-f0-9]{48}$/.test(groupId)||typeof participates!=='boolean')throw Error('그룹 참여 확인');await db.updateDoc(ref('groups',groupId),{masterParticipates:participates});},
    async setGroupRepresentatives(groupId,ids){await requireMaster();if(!/^[a-f0-9]{48}$/.test(groupId)||!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||! /^[a-f0-9]{48}$/.test(id))||new Set(ids).size!==ids.length)throw Error('그룹대표 확인');const rows=await db.getDocsFromServer(db.collection(f,'members'));const candidates=rows.docs.map(x=>x.data()).filter(m=>m.active===true&&memberGroups(m).includes(groupId));if(ids.some(id=>candidates.filter(m=>m.memberId===id).length!==1))throw Error('해당 그룹의 활성 회원만 지정할 수 있습니다.');await db.updateDoc(ref('groups',groupId),{representativeMemberIds:ids});},
    async createGroup(name){await requireMaster();name=String(name??'').trim();if(!name||name.length>80)throw Error('그룹 이름을 확인하세요.');const id=randomId();await db.setDoc(ref('groups',id),{name});return id;},
    async list(){await requireMaster();return (await db.getDocsFromServer(db.collection(f,'members'))).docs.map(x=>x.data());},
    async register(input){await requireMaster();const v=memberInput({...input,memberId:randomId(),active:true});await db.runTransaction(f,async tx=>{const r=ref('members',v.email);if((await tx.get(r)).exists())throw Error('이미 등록된 이메일');tx.set(r,{...v,uid:null});});},
    async edit(email,changes){await requireMaster();const r=ref('members',canonicalEmail(email));await db.runTransaction(f,async tx=>{const s=await tx.get(r);if(!s.exists())throw Error('회원 없음');const v=s.data();const ids=changes.groupIds??(changes.groupId!==undefined?[changes.groupId]:memberGroups(v));const primary=ids.includes(v.groupId)?v.groupId:ids[0];const n=memberInput({...v,name:changes.name??v.name,groupId:primary,groupIds:ids,active:changes.active??v.active});tx.update(r,{name:n.name,groupId:n.groupId,groupIds:n.groupIds,active:n.active});});},
    ...createShareStore({db,f,session,randomId})
  };
}

// Explicit test-only adapter; normal connect(config) never calls this.
export function connectIsolatedPlan({db,f,session,randomId}){
 const store=createTravelStore({db,f,session,randomId,isolatedPlan:true});
 // Do not expose legacy mutations/deletion from a canonical workspace. Only list
 // trips with a canonical server root; offline or unknown schema fails closed.
 return Object.freeze({planVNext:store.planVNext,async listTrips(){
  const before=await session(),trips=await store.listTrips(),rows=[];
  for(const trip of trips){if(trip.archived)continue;const snap=await db.getDocFromServer(db.doc(f,'planVNextTrips',trip.id));if(!snap.exists())continue;const r=snap.data();if(r.schema!=='tripoh-plan-v2'||!Number.isSafeInteger(r.rev)||r.rev<0)throw Error('신규 DB 버전 확인');rows.push(trip);}
  const after=await session();if(before.uid!==after.uid||before.role!==after.role||before.memberId!==after.memberId)throw Error('계정 변경');return rows;
 }});
}

// G3 strict-rules integration contract. Only local emulator; no production switch.
// I05-I08 will attach the verified per-trip selector to the normal screens.
export async function connectIsolatedAuthority({db,f,session,randomId}){
 const {createIsolatedAuthority}=await import('./plan-authority.mjs');
 const gate=createIsolatedAuthority({db,f,session});
 const legacy=createTravelStore({db,f,session,randomId});
 return Object.freeze({authority:gate,async listTrips(){
  const before=await session(),rows=await legacy.listTrips(),out=[];
  for(const row of rows){
   try{out.push({...row,authority:await gate.resolve(row.id)});}
   catch{out.push({id:row.id,name:row.name,authority:{state:'UNKNOWN',writable:false}});}
  }
  const after=await session();if(!before?.uid||before.uid!==after.uid||before.role!==after.role||before.memberId!==after.memberId)throw Error('계정 변경');
  return out;
 }});
}

// G3-005 clean-start entry only; production connect is unchanged.
export async function connectIsolatedFresh(options){
 const {connectFreshIsolatedPlan}=await import('./plan-fresh-entry.mjs');
 return connectFreshIsolatedPlan(options);
}
