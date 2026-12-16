// V45.1: device-local, scoped snapshot repository. Not a login or authorization provider.
// Only trusted online UI adapters may call prepare; no enumeration or automatic cross-user fallback.
import {buildSnapshot,checkSnapshot,snapshotScopeKey,projectOfflineFields,OFFLINE_WINDOW_MS} from './offline-policy.mjs';
const DB='tripoh-offline-v1', STORE='snapshots';
function openDb(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'key'});};
  req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('오프라인 저장소가 다른 창에서 사용 중입니다.'));
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
 });
}
async function transact(run,mode='readwrite'){
 const db=await openDb();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),os=tx.objectStore(STORE);let value,problem;
  const fail=e=>{problem=e;try{tx.abort();}catch{}};
  tx.oncomplete=()=>resolve(value);
  tx.onerror=()=>reject(problem??tx.error??Error('기기 저장 실패'));
  tx.onabort=()=>reject(problem??tx.error??Error('기기 저장 취소'));
  const result=v=>{value=v;};
  try{run(os,result,fail);}catch(e){fail(e);}
 });}finally{db.close();}
}
function get(os,key,fn,fail){
 const req=os.get(key);
 req.onsuccess=()=>{try{fn(req.result);}catch(e){fail(e);}};
}
export async function prepareOfflineSnapshot(args){
 const snapshot=buildSnapshot(args); // validate before opening DB
 return transact((os,result,fail)=>get(os,snapshot.key,old=>{
  if(old&&(snapshot.authorizedAt<old.authorizedAt||snapshot.lastObservedAt<old.lastObservedAt))throw Error('이전 자료로 덮어쓸 수 없습니다. 온라인에서 다시 확인하세요.');
  os.put(snapshot);
  // transaction completion, not request success, is the storage acknowledgement
  result({key:snapshot.key,expiresAt:snapshot.expiresAt});
 },fail));
}
export async function readOfflineSnapshot(scope,now){
 const key=snapshotScopeKey(scope);
 return transact((os,result,fail)=>get(os,key,stored=>{
  if(!stored){result({ok:false,reason:'missing'});return;}
  if(stored.locked===true){result({ok:false,reason:'locked'});return;}
  const check=checkSnapshot(stored,scope,now);
  if(!check.ok){
   // Clock rollback or expiry cannot be reset by another offline read.
   if(check.reason==='expired'||check.reason==='clock'||check.reason==='metadata')os.put({...stored,locked:true});
   result(check);return;
  }
  const payload=projectOfflineFields(stored.payload);
  os.put({...stored,lastObservedAt:now});
  result({...check,payload,authorizedAt:stored.authorizedAt,expiresAt:stored.expiresAt});
 },fail));
}
export async function removeOfflineSnapshot(scope){
 const key=snapshotScopeKey(scope);
 return transact((os,result)=>{os.delete(key);result(true);});
}
export async function lockOfflineSnapshot(scope){
 const key=snapshotScopeKey(scope);
 return transact((os,result,fail)=>get(os,key,stored=>{
  if(stored)os.put({...stored,locked:true});
  result(true);
 },fail));
}

// Explicit device selection. No listing of stored users/trips, no fallback to another scope.
// An online session transition starts by closing the selection, then only a verified
// adapter may prepare/select a snapshot using the returned generation.
const DEVICE='@active-device-v1';
const notify=()=>{try{localStorage.setItem('tripoh-offline-selection-change',crypto.randomUUID());}catch{}};
const changed=async p=>{const v=await p;notify();return v;};
export async function beginOfflineDeviceSession({preserve=false}={}){
 const generation=crypto.randomUUID();
 return changed(transact((os,result,fail)=>get(os,DEVICE,device=>{
  if(!preserve&&device?.scope)os.delete(snapshotScopeKey(device.scope));
  os.put(preserve&&device?.scope?{...device,key:DEVICE,generation,suspended:true}:{key:DEVICE,generation,scope:null});result(generation);
 },fail)));
}
export async function pendingOfflineSelection(generation){
 return transact((os,result,fail)=>get(os,DEVICE,device=>{result(device?.generation===generation&&device.scope?{scope:device.scope,guestBinding:device.guestBinding??null,guestVersion:device.guestVersion??null}:null);},fail));
}
export async function renewActiveOfflineSnapshot({generation,scope,now,routeRevision=null,guestBinding=null,guestVersion=null,memberNoteInput=false,memberExpenseInput=false}){
 const key=snapshotScopeKey(scope);
 return changed(transact((os,result,fail)=>get(os,DEVICE,device=>{
  if(device?.generation!==generation||!device.scope||snapshotScopeKey(device.scope)!==key)throw Error('기기 또는 여행이 변경되었습니다.');
  if(scope.kind==='guest'&&(!guestBinding||!guestVersion||device.guestBinding!==guestBinding||device.guestVersion!==guestVersion))throw Error('공개 자료가 변경되었습니다. 다시 준비하세요.');
  get(os,key,stored=>{
   if(!stored||stored.locked||!Number.isSafeInteger(now)||now<stored.lastObservedAt||now<stored.authorizedAt){result({ok:false,reason:'refresh-required'});return;}
   if(scope.kind==='member'&&(stored.payload.trip.routeRevision??null)!==routeRevision){result({ok:false,reason:'refresh-required'});return;}
   // Server-verified renewal of authorization, not of downloaded data freshness.
   // An explicitly earlier authorization end must not be extended by this path.
   if(stored.expiresAt<stored.authorizedAt+OFFLINE_WINDOW_MS){result({ok:false,reason:'refresh-required'});return;}
   const candidate={...stored,payload:scope.kind==='member'?{...stored.payload,noteInput:stored.payload.noteInput===true&&memberNoteInput===true,expenseInput:stored.payload.expenseInput===true&&memberExpenseInput===true}:stored.payload,authorizedAt:now,expiresAt:now+OFFLINE_WINDOW_MS,lastObservedAt:now,downloadedAt:stored.downloadedAt??stored.authorizedAt};
   if(!checkSnapshot(candidate,scope,now).ok){result({ok:false,reason:'refresh-required'});return;}
   os.put(candidate);os.put({...device,suspended:false});result({ok:true,expiresAt:candidate.expiresAt,downloadedAt:candidate.downloadedAt});
  },fail);
 },fail)));
}
export async function prepareActiveOfflineSnapshot(args,generation){
 const snapshot={...buildSnapshot(args),downloadedAt:args.now};
 const payloadBytes=new TextEncoder().encode(JSON.stringify(snapshot.payload)).byteLength;
 const guestBinding=args.scope.kind==='guest'?args.guestBinding??null:null,guestVersion=args.scope.kind==='guest'?args.guestVersion??null:null;
 if((guestBinding!==null&&!/^[a-f0-9]{64}$/.test(guestBinding))||(guestVersion!==null&&!/^[a-f0-9]{64}$/.test(guestVersion)))throw Error('초대 자료 식별 확인');
 if(typeof generation!=='string'||!generation)throw Error('기기 이용 범위 확인');
 return changed(transact((os,result,fail)=>get(os,DEVICE,device=>{
  if(device?.generation!==generation)throw Error('사용자가 변경되었습니다. 다시 확인하세요.');
  get(os,snapshot.key,old=>{
   if(old&&(snapshot.authorizedAt<old.authorizedAt||snapshot.lastObservedAt<old.lastObservedAt))throw Error('이전 자료로 덮어쓸 수 없습니다.');
   if(device.scope&&snapshotScopeKey(device.scope)!==snapshot.key)os.delete(snapshotScopeKey(device.scope));
   os.put(snapshot);os.put({...device,scope:snapshot.scope,suspended:false,guestBinding,guestVersion});
   result({expiresAt:snapshot.expiresAt,key:snapshot.key,payloadBytes});
  },fail);
 },fail)));
}
export async function readActiveOfflineSnapshot(now){
 return transact((os,result,fail)=>get(os,DEVICE,device=>{
  if(!device?.scope){result({ok:false,reason:'no-selection'});return;}
  if(device.suspended===true){result({ok:false,reason:'revalidation-required'});return;}
  const key=snapshotScopeKey(device.scope);
  get(os,key,stored=>{
   if(!stored||stored.locked){result({ok:false,reason:stored?'locked':'missing'});return;}
   const check=checkSnapshot(stored,device.scope,now);
   if(!check.ok){
    if(['clock','expired','metadata'].includes(check.reason))os.put({...stored,locked:true});
    result(check);return;
   }
   const payload=projectOfflineFields(stored.payload);
   os.put({...stored,lastObservedAt:now});
   result({...check,payload,authorizedAt:stored.authorizedAt,expiresAt:stored.expiresAt,downloadedAt:stored.downloadedAt??stored.authorizedAt,kind:device.scope.kind,scope:device.scope,generation:device.generation});
  },fail);
 },fail));
}
export async function forgetActiveOfflineSnapshot(){
 return changed(transact((os,result,fail)=>get(os,DEVICE,device=>{
  if(device?.scope)os.delete(snapshotScopeKey(device.scope));
  os.put({key:DEVICE,generation:crypto.randomUUID(),scope:null});result(true);
 },fail)));
}

// Member-only manual storage management. Never enumerate other scopes or expose their metadata.
// Inspect is read-only: it cannot renew authorization, unlock a snapshot or update lastObservedAt.
function ownedDevice(device,generation,projectId,uid){
 return !!device?.scope && device.generation===generation && device.scope.kind==='member' &&
 device.scope.projectId===projectId && device.scope.localId===uid;
}
export async function inspectMemberOfflineStorage({generation,projectId,uid,now=Date.now()}){
 return transact((os,result,fail)=>get(os,DEVICE,device=>{
  if(!ownedDevice(device,generation,projectId,uid)){result(null);return;}
  const key=snapshotScopeKey(device.scope);
  get(os,key,stored=>{
   if(!stored){result(null);return;}
   const state=stored.locked?'locked':device.suspended?'revalidation-required':checkSnapshot(stored,device.scope,now).reason??'ready';
   result({tripId:device.scope.tripId,downloadedAt:stored.downloadedAt??stored.authorizedAt,expiresAt:stored.expiresAt,
    payloadBytes:new TextEncoder().encode(JSON.stringify(stored.payload)).byteLength,state,
    name:state==='ready'?String(stored.payload?.trip?.name??'').slice(0,160):''});
  },fail);
 },fail),'readonly');
}
export async function removeMemberOfflineStorage({generation,projectId,uid,tripId,downloadedAt}){
 return changed(transact((os,result,fail)=>get(os,DEVICE,device=>{
  if(!ownedDevice(device,generation,projectId,uid)||device.scope.tripId!==tripId)throw Error('저장된 여행 또는 이용자가 변경되었습니다. 다시 확인하세요.');
  const key=snapshotScopeKey(device.scope);
  get(os,key,stored=>{
   if(!stored||(stored.downloadedAt??stored.authorizedAt)!==downloadedAt)throw Error('여행 자료가 변경되었습니다. 다시 확인하세요.');
   os.delete(key);os.put({key:DEVICE,generation,scope:null});result(true);
  },fail);
 },fail)));
}
