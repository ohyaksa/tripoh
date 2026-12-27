import {executeTripPermanentDelete,planTripPermanentDelete,requirePredepartureDeleteTrip} from './trip-permanent-delete.mjs';
const idOk=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(x);
const tokenOk=x=>typeof x==='string'&&/^[a-f0-9]{48}$/.test(x);
const fail=m=>{throw Error(m);};

// Linked mode deletes only the selected trip tree and documents positively bound
// by tripId. Unbound historical trial-share copies are excluded, never guessed.
// Full historical inventory mode remains isolated to an attested emulator.
export function createFirebaseTripDeleteAdapter({db,f,session,projectId,idToken,fetcher=fetch,emulatorOrigin=null,inventoryProof=null,predepartureOnly=false,linkedOnly=false}){
 if(linkedOnly&&!predepartureOnly)fail('출발 전 연결 자료 삭제 범위 확인');
 if(!/^[a-z][a-z0-9-]{2,62}$/.test(projectId))fail('Firebase project ID');
 if(emulatorOrigin!==null&&(!/^http:\/\/(localhost|127\.0\.0\.1):[0-9]{1,5}$/.test(emulatorOrigin)||!projectId.startsWith('demo-')))fail('격리 시험 프로젝트만 허용');
 const origin=emulatorOrigin??'https://firestore.googleapis.com';
 const prefix='projects/'+projectId+'/databases/(default)/documents/';
 const doc=p=>db.doc(f,...p.split('/'));
 const query=async(name,t)=>(await db.getDocsFromServer(db.query(db.collection(f,name),db.where('tripId','==',t)))).docs;
 let target=null, shares=new Set(), invites=new Set(), deferred=new Set(), rootVerified=false;
 async function master(){const u=await session();if(u?.role!=='master'||!u.uid)fail('마스터만 삭제 가능');return u;}
 async function assertLocked(t){
  if(t!==target)fail('삭제 대상 변경 금지');
  const u=await master(),s=await db.getDocFromServer(doc('tripDeletionJobs/'+t));
  if(!s.exists()||s.data().ownerUid!==u.uid||s.data().state!=='active')fail('삭제 서버 잠금 확인 실패');
 }
 async function external(t){
  if(t!==target)fail('삭제 대상 변경 금지');
  const [regs,guests,legacy,restore]=await Promise.all([
   query('shareRegistry',t),query('guestInvites',t),
   linkedOnly?Promise.resolve({empty:true}):db.getDocsFromServer(db.query(db.collection(f,'sharedTrips'),db.where('schema','==',1),db.limit(1))),
   db.getDocFromServer(doc('restoreJobs/'+t))
  ]);
  if(!legacy.empty)fail('구형 공유 연결 미확인: 삭제 중단');
  if(regs.some(x=>!tokenOk(x.id)||x.data().tripId!==t)||guests.some(x=>!tokenOk(x.id)||x.data().tripId!==t))fail('공유 소유 관계 불일치');
  if(regs.length>8)fail('공유 링크 수가 안전한 원자적 완료 범위를 초과');
  if(predepartureOnly&&regs.length){
   const trip=await db.getDocFromServer(doc('trips/'+t));
   if(!trip.exists())fail('여행 없음');
   // A recorded historical trial share is not itself a reason to reject.
   // Only a presently readable projection blocks pre-departure deletion.
   const epoch=trip.data().shareEpoch??0;
   if(!Number.isSafeInteger(epoch)||epoch<0)fail('여행 공유 상태 확인');
   for(const row of regs){
    const shared=await db.getDocFromServer(doc('sharedTrips/'+row.id));
    if(!shared.exists())continue;
    const v=shared.data(),regEpoch=row.data().epoch;
    if(v.schema!==2||typeof v.active!=='boolean'||!Number.isSafeInteger(regEpoch)||regEpoch<0)fail('공유 상태 확인 불가');
    if(v.active&&regEpoch===epoch)fail('현재 공유 중인 여행은 영구 삭제할 수 없습니다.');
   }
  }
  shares=new Set(regs.map(x=>x.id));invites=new Set(guests.map(x=>x.id));
  return {complete:true,unboundLegacy:false,shares:[...shares].map(token=>({token,tripId:t})),invites:[...invites].map(token=>({token,tripId:t})),restoreJob:restore.exists()};
 }
 function scope(path,collection=false){
  const p=path.split('/');
  if(p.some(x=>!idOk(x))||(p.length%2===0)===collection)fail('삭제 경로 형식 확인');
  if(p[0]==='trips'&&p[1]===target&&p.length>=3)return p;
  if(p[0]==='sharedTrips'&&shares.has(p[1])&&(!collection||p.length>=3))return p;
  if(p[0]==='guestInvites'&&invites.has(p[1])&&(!collection||p.length>=3))return p;
  if(!collection&&p.length===2&&((p[0]==='shareRegistry'&&shares.has(p[1]))||(p[0]==='restoreJobs'&&p[1]===target)))return p;
  fail('삭제 대상 외 경로 차단');
 }
 // Metadata showMissing requires admin credentials in the emulator.
 // Use normal server queries for direct docs and ancestor-scoped collection
 // group queries for descendant names. If any query is denied, abort.
 const nested={privateExpenses:['items'],privateExpenseRestore:['items'],personalChecks:['items'],menus:['items','orders','guestOrders'],schedules:['photos'],expenses:['receipts'],menuOrders:['items'],items:['orders','guestOrders']};
 async function request(url,body){
  const token=await idToken();if(!token)fail('Firebase 인증 토큰 없음');
  const res=await fetcher(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store'});
  if(!res.ok){const detail=emulatorOrigin?(' '+(await res.text()).slice(0,400)):'';fail('하위 자료 서버 전수 조회 실패: '+res.status+detail);}
  return res.json();
 }
 async function queryDescendants(parent,collectionId){
  const endpoint=origin+'/v1/'+prefix+parent.map(encodeURIComponent).join('/')+':runQuery';
  const rows=await request(endpoint,{structuredQuery:{from:[{collectionId,allDescendants:true}],select:{fields:[{fieldPath:'__name__'}]}}});
  if(!Array.isArray(rows)||rows.some(row=>!row||row.skippedResults||row.done===false))fail('하위 조회 응답 확인');
  const expected=prefix+parent.join('/')+'/';
  const names=rows.filter(row=>row.document).map(row=>row.document.name);
  if(names.some(name=>typeof name!=='string'||!name.startsWith(expected)))fail('외부 여행 경로 차단');
  return names;
 }
 async function list(path){
  const parts=scope(path,true), ids=new Set(),tokens=new Set();let pageToken='';
  const expected=prefix+path+'/';
  do{
   const params=new URLSearchParams({pageSize:'100','mask.fieldPaths':'__name__'});
   if(pageToken)params.set('pageToken',pageToken);
   const payload=await request(origin+'/v1/'+prefix+parts.map(encodeURIComponent).join('/')+'?'+params);
   if(!payload||typeof payload!=='object'||(payload.documents!==undefined&&!Array.isArray(payload.documents)))fail('조회 결과 확인');
   for(const row of payload.documents??[]){
    if(typeof row.name!=='string'||!row.name.startsWith(expected))fail('조회 경로 불일치');
    const id=row.name.slice(expected.length);if(!idOk(id)||ids.has(id))fail('조회 문서 ID 오류');ids.add(id);
   }
   pageToken=payload.nextPageToken??'';
   if(typeof pageToken!=='string'||(pageToken&&tokens.has(pageToken)))fail('조회 페이지 반복');
   if(pageToken)tokens.add(pageToken);
  }while(pageToken);
  // The query parent is a concrete document, never the entire database.
  for(const child of (parts.at(-1)==='items'&&parts[2]!=='menus'?[]:nested[parts.at(-1)]??[])){
   const names=await queryDescendants(parts.slice(0,-1),child);
   for(const name of names){
    if(!name.startsWith(expected))continue;
    const rest=name.slice(expected.length).split('/');
    const id=rest[0];if(!idOk(id)||rest.length<3||rest.length%2===0)fail('하위 문서 경로 오류');ids.add(id);
   }
  }
  return {complete:true,includesMissingParents:true,ids:[...ids]};
 }
 const adapter={
  async preflight(t){
   await master();if(!idOk(t)||target!==null&&target!==t)fail('여행 ID 확인');
   if(predepartureOnly){
    const root=await db.getDocFromServer(doc('trips/'+t));
    if(!root.exists())fail('여행 없음');
    requirePredepartureDeleteTrip(root.data());
   }
   // The approved linked-only scope requires server enumeration, not a claim
   // that every old disconnected projection has been found. Full historical
   // inventory still requires an isolated fixture attestation.
   if(!linkedOnly&&(!emulatorOrigin||typeof inventoryProof!=='function'||await inventoryProof(t)!==true))return false;
   target=t;await external(t);return true;
  },
  async lock(t){
   if(t!==target)fail('삭제 대상 변경');const u=await master();
   return db.runTransaction(f,async tx=>{
    const root=await tx.get(doc('trips/'+t)), job=await tx.get(doc('tripDeletionJobs/'+t));
    if(!root.exists())fail('여행 없음');
    if(predepartureOnly)requirePredepartureDeleteTrip(root.data());
    if(job.exists()){if(job.data().state!=='active'||job.data().ownerUid!==u.uid)fail('삭제 잠금 충돌');return true;}
    tx.set(doc('tripDeletionJobs/'+t),{ownerUid:u.uid,state:'active'});return true;
   });
  },
  assertLocked,list,external,
  async remove(t,path){
   await assertLocked(t);scope(path);
   if(path.startsWith('shareRegistry/')){deferred.add(path);return;}
   await db.deleteDoc(doc(path));
  },
  async verifyEmpty(t){
   await assertLocked(t);
   const remaining=await planTripPermanentDelete(t,adapter);
   // Registry ownership stays intact until the final atomic commit.
   rootVerified=false;
   for(const p of remaining){
    if(p.startsWith('shareRegistry/')&&deferred.has(p))continue;
    // The planner intentionally emits the projection root for every still-bound
    // registry, even when that root already disappeared. Verify its absence
    // from the server; never ignore a remaining descendant.
    if(/^sharedTrips\/[a-f0-9]{48}$/.test(p)&&shares.has(p.split('/')[1])){
     if(!(await db.getDocFromServer(doc(p))).exists())continue;
    }
    return false;
   }
   rootVerified=true;return true;
  },
  async finish(t){
   await assertLocked(t);if(!rootVerified||!await adapter.verifyEmpty(t))fail('하위 자료 잔존');
   const batch=db.writeBatch(f);
   for(const path of deferred){scope(path);batch.delete(doc(path));}
   batch.update(doc('tripDeletionJobs/'+t),{state:'done'});
   batch.delete(doc('trips/'+t));await batch.commit();rootVerified=false;
  }
 };
 return adapter;
}
export async function executeFirebaseTripDelete(params,options){
 const adapter=createFirebaseTripDeleteAdapter(options);
 return executeTripPermanentDelete({...params,adapter});
}
