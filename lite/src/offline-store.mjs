// V45.1: device-local, scoped snapshot repository. Not a login or authorization provider.
// Only trusted online UI adapters may call prepare; no enumeration or automatic cross-user fallback.
import {buildSnapshot,checkSnapshot,snapshotScopeKey,projectOfflineFields} from './offline-policy.mjs';
const DB='tripoh-offline-v1', STORE='snapshots';
function openDb(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'key'});};
  req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('오프라인 저장소가 다른 창에서 사용 중입니다.'));
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
 });
}
async function transact(run){
 const db=await openDb();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),os=tx.objectStore(STORE);let value,problem;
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
