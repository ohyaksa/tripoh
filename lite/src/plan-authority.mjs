// G3 isolated selector. Normal production connect() is unchanged.
import {assertPlanIsolation,PLAN_SCHEMA} from './plan-vnext-store.mjs';
const id=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(x))throw Error('여행/작업 ID 확인');return x;};
const sameUser=(a,b)=>a?.uid&&a.uid===b?.uid&&a.role===b.role&&a.memberId===b.memberId;
const fail=()=>{throw Error('DB 전환 상태 확인 · 수정 중지');};
export function selectAuthority(marker,root){
 if(!marker){if(root)fail();return {state:'LEGACY',epoch:0,writable:true};}
 if(!Number.isSafeInteger(marker.epoch)||marker.epoch<1||typeof marker.actor!=='string'||!marker.actor||typeof marker.op!=='string'||!marker.op)fail();
 if(marker.state==='LEGACY'){if(root)fail();return {state:'LEGACY',epoch:marker.epoch,writable:true};}
 if(['FROZEN','STAGED_VERIFIED'].includes(marker.state))return {state:marker.state,epoch:marker.epoch,writable:false};
 if(marker.state!=='CANONICAL'||!root||root.schema!==PLAN_SCHEMA||!Number.isSafeInteger(root.rev)||root.rev<0||typeof root.closed!=='boolean')fail();
 return {state:'CANONICAL',epoch:marker.epoch,writable:!root.closed,revision:root.rev};
}
export function createIsolatedAuthority({db,f,session}){
 assertPlanIsolation(f);const ref=(...p)=>db.doc(f,...p),read=async p=>{const s=await db.getDocFromServer(p);return s.exists()?s.data():null;};
 async function resolve(t){
  id(t);const before=await session();if(!['master','member'].includes(before?.role)||!before.uid)fail();
  const tr=await read(ref('trips',t));if(!tr)fail();
  const a=await read(ref('planAuthorities',t));
  // Staged data MUST NOT be read. Missing marker + unexpected root is denied by strict Rules.
  const r=!a||['LEGACY','CANONICAL'].includes(a.state)?await read(ref('planVNextTrips',t)):null;
  const b=await read(ref('planAuthorities',t)),after=await session();
  if(!sameUser(before,after)||JSON.stringify(a)!==JSON.stringify(b))fail();
  const result=selectAuthority(a,r);return Object.freeze({...result,writable:result.writable&&tr.archived!==true&&tr.status!=='여행완료'});
 }
 async function freeze(t,op){
  id(t);id(op);const u=await session();if(u?.role!=='master'||!u.uid)fail();
  await db.runTransaction(f,async tx=>{
   const a=ref('planAuthorities',t),tr=await tx.get(ref('trips',t)),old=await tx.get(a);
   if(!tr.exists()||tr.data().archived||tr.data().status==='여행완료')fail();
   let epoch=1;
   if(old.exists()){
    const v=old.data();if(v.state==='FROZEN'&&v.actor===u.uid&&v.op===op)return;
    if(v.state!=='LEGACY'||!Number.isSafeInteger(v.epoch)||v.op===op)fail();epoch=v.epoch+1;
   }
   tx.set(a,{state:'FROZEN',epoch,actor:u.uid,op,frozenAt:db.serverTimestamp()});
   tx.update(ref('trips',t),{g3Frozen:true});
  });return resolve(t);
 }
 return Object.freeze({resolve,freeze});
}
