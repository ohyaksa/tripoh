// Isolated archive + encrypted local outbox; never called from production connect().
import {assertFreshPlanConnection,PLAN_SCHEMA} from './plan-vnext-store.mjs';
import {createGuideNotes,validGuideKey,guideNoteData} from './guide-notes.mjs';
const fail=(s)=>{throw Error(s)};
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,80}$/.test(v)?v:fail('ID 확인');
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype;
const ordered=v=>Array.isArray(v)?v.map(ordered):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const json=v=>JSON.stringify(ordered(v));
const eq=(a,b)=>json(a)===json(b);
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const MAX=5000000;
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const unhex=(s,n)=>{if(typeof s!=='string'||s.length!==n*2||!/^[0-9a-f]+$/.test(s))fail('암호화 형식');return Uint8Array.from(s.match(/../g),x=>parseInt(x,16))};
const digest=async x=>hex(await crypto.subtle.digest('SHA-256',enc.encode(json(x))));
import {sealRecovery,openRecovery} from './fresh-crypto.mjs';
export {sealRecovery,openRecovery};
const checkedMap=v=>{if(!plain(v)||Object.keys(v).length>2000)fail('백업 자료 수');for(const [k,d] of Object.entries(v)){id(k);if(!plain(d))fail('백업 자료 형식')}return v};
// Reject retired timing fields even in a correctly hashed archive or receipt history.
function rejectRetiredTiming(x){
 if(x&&typeof x==='object'){
  if(Object.hasOwn(x,'durationMinutes')||Object.hasOwn(x,'bufferMinutes'))fail('체류·여유시간이 있는 구형 백업은 신규 DB에 복원할 수 없습니다.');
  for(const v of Object.values(x))rejectRetiredTiming(v);
 }
}
export async function validatePlanArchive(a){
 if(!plain(a)||a.format!=='tripoh-vnext-archive'||a.version!==1||!['shared','personal'].includes(a.scope)||!plain(a.data))fail('신규 백업 형식 확인');
 id(a.owner);id(a.trip);if(a.digest!==await digest(a.data))fail('백업 무결성 확인');rejectRetiredTiming(a.data);
 if(a.scope==='personal'){if(Object.keys(a.data).join()!=='items')fail('개인자료 범위');for(const d of Object.values(checkedMap(a.data.items)))if(!Number.isSafeInteger(d.revision)||d.revision<1)fail('개인자료 revision');}
 else{const {root,items,ops,orders}=a.data;if(Object.keys(a.data).length!==4||root?.schema!==PLAN_SCHEMA||!Number.isSafeInteger(root.rev)||root.rev<0)fail('공통자료 revision');checkedMap(items);checkedMap(ops);checkedMap(orders);
  const revisions=new Set(),latest={};for(const [k,o] of Object.entries(ops)){if(!Number.isSafeInteger(o.rev)||o.rev!==o.expected+1||o.rev<1||o.rev>root.rev||revisions.has(o.rev)||!Array.isArray(o.ids)||!plain(o.items)||o.ids.length!==Object.keys(o.items).length||o.ids.some(i=>!Object.hasOwn(o.items,i)||o.items[i].op!==k||o.items[i].rev!==o.rev))fail('작업 이력 확인');revisions.add(o.rev);for(const [i,d] of Object.entries(o.items)){id(i);if(!plain(d))fail('작업 원본 형식');if(!Object.hasOwn(latest,i)||latest[i].rev<d.rev)Object.defineProperty(latest,i,{value:d,writable:true,enumerable:true,configurable:true});}}
  if(revisions.size!==root.rev||(root.rev>0&&ops[root.op]?.rev!==root.rev))fail('작업 이력 누락');
  if(!eq(latest,items))fail('최신 원본/이력 누락 또는 불일치');
  for(const [k,rows] of Object.entries(orders)){if(items[k]?.kind!=='menuItem')fail('주문 원본 누락');for(const d of Object.values(checkedMap(rows)))if(!Number.isInteger(d.qty)||d.qty<0||d.qty>99)fail('주문 자료 확인');}
 }
 return a;
}
// Encryption is local-only, not authorization. Reconnect must revalidate account, trip and revision.
export async function sealExpenseDraft(context,t,req,pass){
  const u=context;if(u.role!=='member')fail('회원 경비만 가능');id(u.uid);id(u.memberId);id(req.opId);id(req.expenseId);
  const v=req.input;if(!plain(v)||Object.keys(v).sort().join()!=='amount,date,fx,scheduleId,title'||v.fx!==null||!Number.isSafeInteger(v.amount)||v.amount<0||v.amount>1000000000000||typeof v.title!=='string'||!v.title.trim()||v.title.length>160||!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||!Number.isSafeInteger(req.expectedRevision)||req.expectedRevision<0)fail('오프라인 경비 형식 확인');id(v.scheduleId);
  return sealRecovery({memberId:u.memberId,req:{opId:req.opId,expenseId:req.expenseId,expectedRevision:req.expectedRevision,input:v}},pass,'expense-draft',u.uid,t);
}
export function createPlanRecovery({db,f,session,readPlan,saveMemberExpense}){
 assertFreshPlanConnection(f);
 const path=(t,...p)=>db.doc(f,'planVNextTrips',id(t),...p),col=(t,...p)=>db.collection(f,'planVNextTrips',id(t),...p);
 const get=async r=>{const s=await db.getDocFromServer(r);return s.exists()?s.data():null};
 const list=async r=>Object.fromEntries((await db.getDocsFromServer(r)).docs.map(d=>[d.id,d.data()]));
 const actor=async()=>{const u=await session();if(!['master','member'].includes(u?.role))fail('계정 권한 확인');id(u.uid);return u};
 const sameActor=async u=>{const next=await actor();if(next.uid!==u.uid||next.role!==u.role||next.memberId!==u.memberId)fail('계정 변경')};
 async function capture(t,scope,u){
  if(scope==='personal')return {items:await list(col(t,'personal',u.uid,'items'))};
  if(scope!=='shared'||u.role!=='master')fail('마스터만 공통 백업 가능');
  const root=await get(path(t));if(!root)fail('여행 없음');
  const [items,ops]=await Promise.all([list(col(t,'items')),list(col(t,'ops'))]);const orders={};
  for(const [k,v] of Object.entries(items))if(v.kind==='menuItem')orders[k]=await list(col(t,'orders',k,'people'));
  if(!eq(root,await get(path(t))))fail('백업 중 변경');
  return {root,items,ops,orders};
 }
 async function exportArchive(t,scope,pass){
  const u=await actor();const a=await capture(t,scope,u),b=await capture(t,scope,u);
  if(!eq(a,b))fail('백업 중 변경');await sameActor(u);
  const v={format:'tripoh-vnext-archive',version:1,owner:u.uid,trip:t,scope,data:a,digest:await digest(a)};
  await validatePlanArchive(v);return sealRecovery(v,pass,scope,u.uid,t);
 }
 // Recovery preview is deliberately inactive: archive data never replaces a live trip.
 async function previewArchive(t,scope,pass,envelope){
  const u=await actor();if(scope==='shared'&&u.role!=='master')fail('마스터만 복원 가능');
  await readPlan(t);const a=await validatePlanArchive(await openRecovery(envelope,pass,scope,u.uid,t));
  if(a.owner!==u.uid||a.trip!==t||a.scope!==scope)fail('복원 범위 확인');await sameActor(u);return {archive:a,active:false,overwrite:false};
 }
 // Only an already-authorized member expense draft is supported; no private booking, shared writes or cached credentials.
 async function queueExpense(t,req,pass){
  return sealExpenseDraft(await actor(),t,req,pass);
 }
 async function syncExpense(t,pass,envelope){
  const u=await actor();if(u.role!=='member')fail('회원 경비만 가능');
  const v=await openRecovery(envelope,pass,'expense-draft',u.uid,t);if(v.memberId!==u.memberId)fail('회원 변경');
  // Online server read proves current access; original revision/operation ID are never silently rebased.
  const live=await readPlan(t),existing=live.items['x_'+id(u.memberId)+'_'+id(v.req.expenseId)];if(existing&&existing.op!=='m_'+u.memberId+'_'+id(v.req.opId))fail('기존 경비 덮어쓰기 금지');await sameActor(u);const r=await saveMemberExpense(t,v.req);
  return {acknowledged:true,operationId:r.operationId,revision:r.revision,replayed:r.replayed};
 }
 
 // Storage is injected (e.g. localStorage); the persisted value contains only authenticated ciphertext.
 const guide=createGuideNotes({db,f,session});
 const storageSlot=async(u,t,kind,k)=>'tripoh-vnext:'+await digest([u.uid,t,kind,id(k)]);
 const persist=async(storage,k,value)=>{const text=json(value);if(storage.putIfAbsent)await storage.putIfAbsent(k,text);else{if(await storage.getItem(k)!==null)fail('기존 보관 자료 덮어쓰기 금지');await storage.setItem(k,text);}if(await storage.getItem(k)!==text)fail('보관 자료 확인 실패')};
 async function stageArchive(t,scope,pass,envelope,storage,stageId){
  const u=await actor(),v=await previewArchive(t,scope,pass,envelope);await sameActor(u);
  const k=await storageSlot(u,t,'archive-'+scope,stageId);await persist(storage,k,envelope);return {stageId,active:false,records:Object.keys(v.archive.data.items).length};
 }
 async function openStagedArchive(t,scope,pass,storage,stageId){
  const u=await actor(),k=await storageSlot(u,t,'archive-'+scope,stageId),v=await storage.getItem(k);if(v===null)fail('복원 준비 자료 없음');return previewArchive(t,scope,pass,JSON.parse(v));
 }
 async function persistExpenseDraft(t,req,pass,storage){
  const u=await actor(),e=await queueExpense(t,req,pass);await sameActor(u);const k=await storageSlot(u,t,'draft',req.opId);await persist(storage,k,e);return {draftId:req.opId,pending:true};
 }
 async function reconnectExpenseDraft(t,pass,storage,draftId){
  const u=await actor(),k=await storageSlot(u,t,'draft',draftId),text=await storage.getItem(k);if(text===null)fail('대기 자료 없음');
  const e=JSON.parse(text),ack=await syncExpense(t,pass,e);await sameActor(u);
  // Never remove the only saved copy automatically: explicit user cleanup after exact ack.
  return {...ack,draftId,retained:true};
 }
 async function persistGuideDraft(t,req,pass,storage){
  const u=await actor();if(!validGuideKey(req.key)||!Number.isSafeInteger(req.baseRev)||req.baseRev<0)fail('안내 메모 기준 확인');id(req.draftId);
  const input=guideNoteData({memo:req.input.memo,photos:req.input.photos,rev:req.baseRev+1,...(req.input.checked===undefined?{}:{checked:req.input.checked})});
  const e=await sealRecovery({key:req.key,baseRev:req.baseRev,memberId:u.memberId??null,input,allowPublish:req.allowPublish===true},pass,'guide-draft',u.uid,t);await sameActor(u);
  await persist(storage,await storageSlot(u,t,'guide',req.draftId),e);return {draftId:req.draftId,pending:true};
 }
 async function reconnectGuideDraft(t,pass,storage,draftId){
  const u=await actor(),text=await storage.getItem(await storageSlot(u,t,'guide',draftId));if(text===null)fail('대기 자료 없음');
  const v=await openRecovery(JSON.parse(text),pass,'guide-draft',u.uid,t);if(v.memberId!==(u.memberId??null))fail('회원 변경');
  await readPlan(t);if((await get(path(t)))?.closed!==false)fail('신규 DB 잠금');await sameActor(u);if(!await guide.offlineWriteAllowed(t,u.uid))fail('안내 메모 권한 확인');
  const verified=await guide.syncOfflineNote(t,v.key,v.input,v.baseRev,u.uid,{verifyOnly:true});const result=verified.status==='confirmed'?{...verified,contentConfirmedOnly:true}:await guide.syncOfflineNote(t,v.key,v.input,v.baseRev,u.uid,{allowPublish:v.allowPublish===true});await sameActor(u);return {...result,draftId,retained:true};
 }
 return Object.freeze({exportArchive,previewArchive,stageArchive,openStagedArchive,queueExpense,syncExpense,persistExpenseDraft,reconnectExpenseDraft,persistGuideDraft,reconnectGuideDraft});
}
