import {freshOfflineNamespace} from './g4-target.mjs';
// Offline feature holds ciphertext only, no access tokens or SDK; no legacy store opened.
import {sealRecovery,openRecovery} from './fresh-crypto.mjs';
const checkId=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(x))throw Error('ID 확인');return x;};
const code=x=>{if(!/^[0-9a-f]{48}$/.test(x??''))throw Error('오프라인 보관 번호 확인');return x;};
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
const epoch=x=>{if(!/^[0-9a-f-]{36}$/.test(x??''))throw Error('신규 여행 세대 확인');return x;};
const openDb=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(freshOfflineNamespace(),1);r.onupgradeneeded=()=>{r.result.createObjectStore('snapshots');r.result.createObjectStore('drafts');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('오프라인 저장소 잠김'));});
async function run(store,mode,fn){const db=await openDb();try{return await new Promise((resolve,reject)=>{const t=db.transaction(store,mode);let result;const r=fn(t.objectStore(store));r.onsuccess=()=>result=r.result;t.oncomplete=()=>resolve(result);t.onabort=()=>reject(t.error??Error('오프라인 저장 실패'));t.onerror=()=>reject(t.error??Error('오프라인 저장 실패'));});}finally{db.close();}}
const envelope=x=>{if(!x||Object.keys(x).sort().join()!=='cipher,format,iv,salt,version'||x.format!=='tripoh-vnext-encrypted'||x.version!==1)throw Error('암호문 확인');return x;};
const text=(x,n)=>String(x??'').slice(0,n);
const snapshotCheck=(v,{stale=false}={})=>{if(v?.format!=='tripoh-fresh-offline-view'||v.version!==1||!['master','member'].includes(v.role)||!Number.isSafeInteger(v.capturedAt)||!Number.isSafeInteger(v.expiresAt)||v.expiresAt!==v.capturedAt+86400000||v.capturedAt>Date.now()+60000||!stale&&Date.now()>v.expiresAt||!Array.isArray(v.schedules)||v.schedules.length>600)throw Error('오프라인 자료 만료 또는 형식 확인');checkId(v.uid);checkId(v.tripId);epoch(v.epoch);return v;};
export async function saveFreshOfflineView(s,tripId,pass){
 if(!s?.freshEpoch||!s.actorUid||!Array.isArray(s.schedules)||s.schedules.length>600)throw Error('온라인 신규 여행 확인');
 const capturedAt=Date.now(),locator=random(),v=snapshotCheck({format:'tripoh-fresh-offline-view',version:1,uid:checkId(s.actorUid),tripId:checkId(tripId),epoch:epoch(s.freshEpoch),role:s.role,memberId:s.role==='member'?checkId(s.memberId):null,revision:Number.isSafeInteger(s.revision)?s.revision:null,editable:s.editable===true,financialOpen:s.extras?.closure?.closed!==true,capturedAt,expiresAt:capturedAt+86400000,trip:{name:text(s.tripInfo.name,100),start:text(s.tripInfo.start,10),end:text(s.tripInfo.end,10)},schedules:s.schedules.map(x=>({day:Number.isInteger(x.day)?x.day:0,time:text(x.time,10),place:text(x.place,160),category:text(x.category,80),...(s.extras?.closure?.closed!==true&&x.locator?.kind==='single'&&Number.isFinite(x.budget)&&x.budget>=1?{expenseTarget:checkId(x.id)}:{})}))});
 const e=await sealRecovery(v,pass,'fresh-offline-view','local',locator);await run('snapshots','readwrite',st=>st.add(envelope(e),locator));return locator;
}
export async function openFreshOfflineView(locator,pass,{stale=false}={}){const e=await run('snapshots','readonly',st=>st.get(code(locator)));if(!e)throw Error('보관 번호 또는 자료 확인');return snapshotCheck(await openRecovery(envelope(e),pass,'fresh-offline-view','local',locator),{stale});}
export async function queueFreshOfflineRecord(locator,pass,record){
 const v=await openFreshOfflineView(locator,pass);if(!v.editable||typeof record!=='string'||!record.trim()||record.length>2000)throw Error('편집 가능한 여행과 기록 확인');
 const id='r_'+random(),inner=await sealRecovery({epoch:v.epoch,key:id,data:{kind:'record',text:record.trim(),asset:''},expectedRevision:0},pass,'fresh-personal-v2',v.uid,v.tripId);
 return appendDraft(locator,pass,id,inner,'record');
}
export async function queueFreshOfflineExpense(locator,pass,input){
 const v=await openFreshOfflineView(locator,pass);
 if(v.role!=='member'||!v.editable||v.financialOpen===false||!v.memberId||!Number.isSafeInteger(v.revision)||v.revision<0)throw Error('편집 가능한 회원 여행 및 신규 보관 자료 확인');
 const {scheduleId,title,date,amount}=input??{};
 const target=v.schedules.find(s=>s.expenseTarget===scheduleId);const expectedDate=target?new Date(Date.parse(v.trip.start+'T00:00:00Z')+(target.day-1)*86400000).toISOString().slice(0,10):null;
 if(!target||date!==expectedDate||typeof title!=='string'||!title.trim()||title.length>160||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<v.trip.start||date>v.trip.end||!Number.isSafeInteger(amount)||amount<0||amount>1000000000000)throw Error('경비 일정·날짜·금액 확인');
 // Single new expense per snapshot: no unapproved rebase of the shared revision.
 // Stable ID is deliberately shorter than the combined member/expense key limit.
 const id='e_'+random().slice(0,24),req={opId:id,expenseId:id,expectedRevision:v.revision,input:{title:title.trim(),date,amount,fx:null,scheduleId}};
 const draft=await sealRecovery({memberId:v.memberId,req},pass,'expense-draft',v.uid,v.tripId);
 const inner=await sealRecovery({epoch:v.epoch,memberId:v.memberId,inner:draft},pass,'fresh-expense-v2',v.uid,v.tripId);
 return appendDraft(locator,pass,id,inner,'expense','expense');
}
async function appendDraft(locator,pass,id,inner,kind,storageId=id){
 // Separate immutable record; indexes contain random locator and ID only.
 const outer=await sealRecovery({id,inner,kind},pass,'fresh-offline-outbox','local',locator);
 const bounds=IDBKeyRange.bound([code(locator),''],[locator,'~']);const db=await openDb();
 try{await new Promise((resolve,reject)=>{const t=db.transaction('drafts','readwrite'),st=t.objectStore('drafts'),count=st.count(bounds);let limited=false;count.onsuccess=()=>{if(count.result>=100){limited=true;t.abort();return;}st.add(envelope(outer),[locator,storageId]);};t.oncomplete=resolve;t.onabort=()=>reject(limited?Error('오프라인 대기 100건 한도'):t.error??Error('오프라인 저장 실패'));t.onerror=()=>reject(t.error??Error('오프라인 저장 실패'));});}finally{db.close();}
 return id;
}
export async function syncFreshOfflineRecords({locator,pass,snap,tripId,api,isCurrent=()=>true}){
 const v=await openFreshOfflineView(locator,pass,{stale:true});if(!isCurrent()||v.uid!==snap.actorUid||v.role!==snap.role||(v.memberId!=null&&v.memberId!==snap.memberId)||v.tripId!==tripId||v.epoch!==snap.freshEpoch||!snap.editable)throw Error('현재 계정·여행·세대 또는 권한 확인');
 const bounds=IDBKeyRange.bound([code(locator),''],[locator,'~']),rows=await run('drafts','readonly',st=>st.getAll(bounds,101));if(rows.length>100)throw Error('대기 자료 한도');let acknowledged=0,replayed=0,blocked=0;
 for(const x of rows){if(!isCurrent())throw Error('계정 또는 화면 변경');const r=await openRecovery(envelope(x),pass,'fresh-offline-outbox','local',locator);if(!isCurrent())throw Error('계정 또는 화면 변경');checkId(r.id);const kind=r.kind??'record';if(!['record','expense'].includes(kind))throw Error('대기 자료 종류 확인');if(kind==='expense'&&(v.role!=='member'||v.memberId!==snap.memberId||typeof api.syncExpense!=='function'))throw Error('현재 회원 경비 권한 확인');if(kind==='expense'&&snap.extras?.closure?.closed===true){blocked++;continue;}const out=await (kind==='expense'?api.syncExpense(tripId,pass,envelope(r.inner)):api.syncPersonal(tripId,pass,envelope(r.inner)));if(!out?.acknowledged)throw Error('서버 미승인 · 원본 보존');acknowledged++;if(out.replayed)replayed++;}
 return {acknowledged,replayed,blocked};
}
