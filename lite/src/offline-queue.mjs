// V46.1 staging: durable member draft/outbox only. No server write or automatic retry.
// Trusted UI must verify the active member scope, role and offline lease before entry.
// Scope is a local partition, not proof of authentication.
import {snapshotScopeKey} from './offline-policy.mjs';
import {expenseData} from './travel-expense-data.mjs';
import {guideNoteData,validGuideKey} from './guide-notes.mjs';
const DB='tripoh-outbox-v1',STORE='operations';
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const ensure=(ok,msg)=>{if(!ok)throw Error(msg);};
function memberKey(scope){ensure(scope?.kind==='member','오프라인 수정은 정식 회원만 가능합니다.');return snapshotScopeKey(scope);}
export function makeDraft(scope,input,{now=Date.now(),opId=crypto.randomUUID()}={}){
 const partition=memberKey(scope);
 ensure(validId(opId)&&Number.isSafeInteger(now)&&now>=0,'작업 식별 확인');
 let payload,recordId;
 if(input?.kind==='expense-create'){
  // Author is assigned only by the verified server adapter, never trusted from local input.
  const {authorMemberId,...fields}=expenseData(input.payload,'local-draft');
  payload=fields;recordId=opId;
 }else if(input?.kind==='guide-note-edit'){
  ensure(validGuideKey(input.recordId)&&Number.isSafeInteger(input.baseRev)&&input.baseRev>=0&&input.baseRev<2147483647,'메모 기준 버전 확인');
  const validated=guideNoteData({memo:input.payload?.memo,photos:input.payload?.photos,rev:input.baseRev+1,...(input.payload?.checked!==undefined?{checked:input.payload.checked}:{})});
  const {rev,...fields}=validated;payload=fields;recordId=input.recordId;
 }else throw Error('지원하지 않는 오프라인 작업');
 return {key:JSON.stringify([partition,opId]),partition,opId,recordId,kind:input.kind,baseRev:input.kind==='guide-note-edit'?input.baseRev:null,payload,state:'queued',createdAt:now,updatedAt:now,attempts:0};
}
function dbOpen(){return new Promise((resolve,reject)=>{
 const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore(STORE,{keyPath:'key'});s.createIndex('partition','partition');};
 r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('다른 창에서 저장소 사용 중'));r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>db.close();resolve(db);};
});}
async function txn(run){const db=await dbOpen();try{return await new Promise((resolve,reject)=>{
 const t=db.transaction(STORE,'readwrite'),s=t.objectStore(STORE);let value,error;
 const fail=e=>{error=e;try{t.abort();}catch{}};
 t.oncomplete=()=>resolve(value);t.onabort=()=>reject(error??t.error??Error('저장 취소'));t.onerror=()=>reject(error??t.error??Error('저장 실패'));
 try{run(s,v=>{value=v;},fail);}catch(e){fail(e);}
});}finally{db.close();}}
function read(s,key,fn,fail){const r=s.get(key);r.onsuccess=()=>{try{fn(r.result);}catch(e){fail(e);}};}
export async function enqueueDraft(scope,input,opts){
 const row=makeDraft(scope,input,opts);
 return txn((s,done,fail)=>read(s,row.key,old=>{
  if(old){ensure(old.kind===row.kind&&old.recordId===row.recordId&&old.baseRev===row.baseRev&&JSON.stringify(old.payload)===JSON.stringify(row.payload),'동일 작업 ID의 내용 변경 금지');done(old);return;}
  if(row.kind==='guide-note-edit'){
   const req=s.index('partition').getAll(row.partition);req.onsuccess=()=>{try{ensure(!req.result.some(x=>x.kind===row.kind&&x.recordId===row.recordId&&x.state!=='discarded'&&(x.state!=='confirmed'||x.baseRev>=row.baseRev)),'이미 보관한 메모가 있습니다. 먼저 저장을 확인하고 여행 자료를 다시 준비하세요.');s.add(row);done(row);}catch(e){fail(e);}};return;
  }
  s.add(row);done(row);
 },fail));
}
export async function listDrafts(scope){
 const partition=memberKey(scope);
 return txn((s,done,fail)=>{const r=s.index('partition').getAll(partition);r.onsuccess=()=>{try{done(r.result.sort((a,b)=>a.createdAt-b.createdAt||a.opId.localeCompare(b.opId)));}catch(e){fail(e);}};});
}
// Status is changed by a future verified sync adapter, never by network status alone.
// Sending is intentionally sticky on restart: unknown outcome requires reconciliation.
export async function transitionDraft(scope,opId,next,{expectedState,now=Date.now(),serverReceipt=null,noWriteReason=null}={}){
 const partition=memberKey(scope);ensure(validId(opId)&&Number.isSafeInteger(now)&&now>=0,'작업 확인');
 const allowed={queued:['sending','discarded'],sending:['confirmed','uncertain','conflict','rejected','queued'],uncertain:['confirmed','conflict','rejected'],conflict:['discarded'],rejected:['discarded'],confirmed:[],discarded:[]};
 return txn((s,done,fail)=>read(s,JSON.stringify([partition,opId]),old=>{
  ensure(old&&old.state===expectedState&&allowed[old.state]?.includes(next),'작업 상태 충돌 또는 중복 실행');
  if(old.state==='sending'&&next==='queued')ensure(old.kind==='guide-note-edit'&&noWriteReason==='publication-consent'||old.kind==='expense-create'&&noWriteReason==='settlement-hold','재전송 전 저장 확인 필요');
  ensure(now>=old.updatedAt,'작업 시각 확인');
  if(next==='confirmed')ensure(serverReceipt?.opId===old.opId&&serverReceipt?.recordId===old.recordId&&serverReceipt?.verified===true,'서버 저장 확인 필요');
  const row={...old,state:next,updatedAt:now,attempts:old.attempts+(next==='sending'?1:0)};
  if(next==='queued'&&noWriteReason==='settlement-hold')row.holdReason='settlement-hold';else delete row.holdReason;
  if(next==='confirmed')row.receipt={opId:serverReceipt.opId,recordId:serverReceipt.recordId,...(old.kind==='guide-note-edit'?{sharePending:serverReceipt.sharePending===true}:{})};
  // Keep draft and receipt; explicit future retention/cleanup policy only.
  s.put(row);done(row);
 },fail));
}

// Metadata only for the authenticated owner's logout guard. No cross-user payload listing.
export async function countPendingForMember(projectId,uid){
 ensure(validId(projectId)&&validId(uid),'회원 범위 확인');
 return txn((s,done,fail)=>{let count=0;const r=s.openCursor();r.onsuccess=()=>{try{const c=r.result;if(!c){done(count);return;}const row=c.value;const p=JSON.parse(row.partition);if(p[0]===projectId&&p[1]==='member'&&p[2]===uid&&!['confirmed','discarded'].includes(row.state))count++;c.continue();}catch(e){fail(e);}};});
}

// Metadata only: discover this verified owner's trips with auto-eligible expense drafts.
export async function pendingExpenseScopes(projectId,uid){
 ensure(validId(projectId)&&validId(uid),'회원 범위 확인');
 return txn((s,done,fail)=>{const trips=new Set(),r=s.openCursor();r.onsuccess=()=>{try{const c=r.result;if(!c){done([...trips].sort().map(tripId=>({projectId,kind:'member',localId:uid,tripId})));return;}const row=c.value,p=JSON.parse(row.partition);if(p[0]===projectId&&p[1]==='member'&&p[2]===uid&&validId(p[3])&&row.kind==='expense-create'&&['queued','uncertain'].includes(row.state))trips.add(p[3]);c.continue();}catch(e){fail(e);}};});
}

// Only current account/trip expense drafts count toward the local settlement preflight.
export async function countPendingTripExpenses(scope){
 const rows=await listDrafts(scope);
 return rows.filter(r=>r.kind==='expense-create'&&!['confirmed','discarded'].includes(r.state)).length;
}
