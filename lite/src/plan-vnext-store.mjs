import {productionFreshMarker} from './g4-target.mjs';
import {createPlanRecovery} from './plan-vnext-recovery.mjs';
import {createExtrasAdapter,EXTRA_KINDS,projectExtras} from './plan-vnext-extras.mjs';
import {createDomainAdapter,projectDomains} from './plan-vnext-domains.mjs';
// G2-003 isolated implementation. Never initialized by production connect().
export const PLAN_SCHEMA='tripoh-plan-v2';
export const ISOLATED_PROJECT='demo-tripoh-g2-003';
const MAX_ITEMS=16, MAX_EDITS=8, PATCH_KEYS=['time','manualKm','manualMins'];
const err=(message,code='plan-invalid')=>Object.assign(new Error(message),{code});
const id=v=>{if(typeof v!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(v))throw err('자료 ID 확인');return v;};
const isPlain=v=>v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
function canonical(v){
 if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return v;
 if(v&&Number.isSafeInteger(v.seconds)&&Number.isSafeInteger(v.nanoseconds)&&typeof v.toMillis==='function')return {__timestamp:[v.seconds,v.nanoseconds]};
 if(Array.isArray(v))return v.map(canonical);
 if(isPlain(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
 throw err('자료 형식 확인');
}
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const revision=v=>{if(!Number.isSafeInteger(v)||v<0||v>=Number.MAX_SAFE_INTEGER)throw err('변경번호 확인');return v;};
const exactKeys=(a,keys)=>isPlain(a)&&Object.keys(a).every(k=>keys.includes(k))&&keys.every(k=>Object.hasOwn(a,k));
const noDwell=x=>{if(x&&typeof x==='object'){if(['durationMinutes','bufferMinutes'].some(k=>Object.hasOwn(x,k)))throw err('체류·여유시간 필드는 새 DB에서 허용되지 않습니다.');for(const v of Object.values(x))noDwell(v);}};
const checkedItems=x=>{if(!isPlain(x)||Object.keys(x).length<1||Object.keys(x).length>MAX_ITEMS)throw err('저장 대상 1~16개 확인');for(const [k,v] of Object.entries(x)){id(k);if(!isPlain(v)||Object.hasOwn(v,'rev')||Object.hasOwn(v,'op'))throw err('원본 자료 형식 확인');noDwell(v);canonical(v);}return x;};
const stamp=(x,rev,op)=>Object.fromEntries(Object.keys(x).sort().map(k=>[k,{...x[k],rev,op}]));
const ownItems=(x)=>Object.fromEntries(Object.entries(x).map(([k,{rev,op,...v}])=>[k,v]));
function changed(old,n){
 if(!old)return 0;
 if(n.kind==='single')return Number(['day','time','manualKm','manualMins'].some(k=>Object.hasOwn(old.row,k)!==Object.hasOwn(n.row,k)||!same(old.row[k]??null,n.row[k]??null)));
 if(n.kind==='page')return Object.keys(old.events.times).filter(k=>Object.hasOwn(n.events.times,k)&&!same(old.events.times[k],n.events.times[k])).length;
 if(n.kind==='service')return Number(!same(old.start,n.start))+Number(!same(old.end,n.end));
 return 0;
}
const scopeDay=(legacy,row)=>{let days=(Date.parse(legacy.end+'T00:00:00Z')-Date.parse(legacy.start+'T00:00:00Z'))/86400000+1;if(!Number.isInteger(days)||days<1||!Number.isInteger(row.day)||row.day<1||row.day>Math.min(days,366))throw err('여행 일차 확인');};
const guardRoot=(v)=>{if(!v||v.schema!==PLAN_SCHEMA||!Number.isSafeInteger(v.rev)||v.rev<0)throw err('신규 DB 활성화 또는 버전 확인','plan-schema');return v;};
export function assertPlanIsolation(f){
 const instance=f?._delegate??f;
 if(instance?.app?.options?.projectId!==ISOLATED_PROJECT||instance?._getSettings?.()?.host!=='127.0.0.1:8787')throw err('격리 Emulator 이외 신규 DB 접근 차단','plan-isolation');
}
export function assertFreshPlanConnection(f){
 if(!productionFreshMarker(f))assertPlanIsolation(f);
}
export function createPlanVNextStore({db,f,session,normalizeSchedule,domainContext}){
 assertFreshPlanConnection(f);
 const path=(t,...p)=>db.doc(f,'planVNextTrips',id(t),...p),legacy=t=>db.doc(f,'trips',id(t));
 const master=async()=>{const u=await session();if(u?.role!=='master'||typeof u.uid!=='string'||!u.uid)throw err('마스터만 관리 가능','permission-denied');return u;};
 const from=async r=>{const s=await db.getDocFromServer(r);return s.exists()?s.data():null;};
 function row(input){if(!isPlain(input)||['durationMinutes','bufferMinutes'].some(k=>Object.hasOwn(input,k)))throw err('체류·여유시간 필드는 새 DB에서 허용되지 않습니다.');const v=normalizeSchedule(input);if(v.time!==''&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time))throw err('현지 시각 확인');return v;}
 function patches(input){
  if(!Array.isArray(input)||input.length<1||input.length>MAX_EDITS)throw err('일괄 변경 1~8개 확인');
  const out={};for(const p of input){if(!exactKeys(p,['id','fields'])||!id(p.id).startsWith('n_')||Object.hasOwn(out,p.id)||!isPlain(p.fields)||!Object.keys(p.fields).length||Object.keys(p.fields).some(k=>!PATCH_KEYS.includes(k)))throw err('일정 변경 필드 확인');canonical(p.fields);out[p.id]=p.fields;}return out;
 }
 function patchRows(before,fields){return Object.fromEntries(Object.keys(fields).map(k=>{if(!before[k])throw err('기존 일정 없음');let next=row({...before[k],...fields[k]});if(same(next,before[k]))throw err('변경된 일정 없음');return [k,{kind:'single',row:next}]}));}
 async function transact(t,req){
  id(t);id(req.opId);revision(req.expectedRevision);const user=req.memberWrite?await session():await master(),r=path(t),o=path(t,'ops',req.opId),expected=req.expectedRevision;
  const mode=req.mode,original=req.original??'';
  if(req.memberWrite&&(user?.role!=='member'||typeof user.uid!=='string'||mode!=='write'||Object.keys(req.items).length!==1))throw err('회원 단일 자료만 수정 가능','permission-denied');
  return db.runTransaction(f,async tx=>{
   const [rs,os,ls]=await Promise.all([tx.get(r),tx.get(o),tx.get(legacy(t))]);
   const root=guardRoot(rs.exists()?rs.data():null),lv=ls.exists()?ls.data():null;
   if(req.expectedLegacy&&!same(lv,req.expectedLegacy))throw err('여행 경로가 변경되었습니다.','plan-stale');
   if(!lv||lv.archived===true||lv.status==='여행완료'||root.closed)throw err('수정 가능 여행 없음','plan-closed');
   if(os.exists()){
    const h=os.data();let submitted=mode==='write'?req.items:mode==='patch'?patchRows(h.before,req.fields):ownItems(h.items);
    if(h.actor!==user.uid||h.expected!==expected||h.mode!==mode||h.original!==original||!same(stamp(submitted,h.rev,req.opId),h.items))throw err('이미 사용된 작업 ID','plan-op-conflict');
    return {operationId:req.opId,revision:h.rev,replayed:true};
   }
   if(root.rev!==expected)throw err('일정이 변경되었습니다. 다시 조회하세요.','plan-stale');
   let source=null,ids=mode==='write'?Object.keys(req.items):mode==='patch'?Object.keys(req.fields):null;
   if(mode==='undo'){
    if(original===req.opId)throw err('새 작업 ID 필요');
    const originalDoc=await tx.get(path(t,'ops',id(original)));source=originalDoc.exists()?originalDoc.data():null;
    if(!source||source.mode!=='patch'||source.actor!==user.uid||source.rev!==expected)throw err('원본 변경 또는 최신 상태 확인','plan-undo');
    ids=source.ids;
   }
   const refs=ids.map(k=>path(t,'items',id(k))),snapshots=await Promise.all(refs.map(x=>tx.get(x)));
   const old=Object.fromEntries(snapshots.filter(x=>x.exists()).map(x=>[x.id,x.data()]));
   let before={},items;
   if(mode==='write')items=req.items;
   else{
    for(const k of ids){if(old[k]?.kind!=='single')throw err('일반 일정만 일괄 변경 가능');before[k]=old[k].row;}
    if(mode==='patch')items=patchRows(before,req.fields);
    else{if(!same(before,Object.fromEntries(ids.map(k=>[k,source.items[k].row]))))throw err('원본 변경 상태 불일치','plan-undo');items=Object.fromEntries(ids.map(k=>[k,{kind:'single',row:source.before[k]}]));}
   }
   checkedItems(items);let edits={};
   for(const [k,v] of Object.entries(items)){if(v.kind==='single')scopeDay(lv,v.row);let n=changed(old[k],v);if(n)edits[k]=n;}
   if(Object.values(edits).reduce((a,b)=>a+b,0)>MAX_EDITS)throw err('한 번에 변경할 수 있는 일정은 8개입니다.');
   const rev=expected+1,stamped=stamp(items,rev,req.opId),c={actor:user.uid,expected,rev,ids:Object.keys(stamped),items:stamped,edits,mode,original,before};
   if(new TextEncoder().encode(JSON.stringify(canonical(c))).length>400000)throw err('작업 자료 크기 초과');
   tx.update(r,{rev,op:req.opId});tx.set(o,c);
   for(const k of c.ids)tx.set(path(t,'items',k),stamped[k]);
   return {operationId:req.opId,revision:rev,replayed:false};
  });
 }
 async function readPlan(t,{includePrivate=false}={}){
  const u=await session();if(includePrivate&&u.role!=='master')throw err('개인 예약 상세 접근 불가','permission-denied');
  const a=guardRoot(await from(path(t)));
  const c=db.collection(f,'planVNextTrips',id(t),'items'), kinds=['service','page','single','expense','photo','summary','domainPublic',...EXTRA_KINDS];
  if(includePrivate)kinds.push('booking','domain','domainHidden');
  const docs=(await db.getDocsFromServer(db.query(c,db.where('kind','in',kinds)))).docs;
  const b=guardRoot(await from(path(t)));if(!same(a,b))throw err('변경 중인 자료입니다. 다시 조회하세요.','plan-stale');
  const items=Object.fromEntries(docs.map(s=>[s.id,s.data()])),schedules=[];
  for(const [k,v] of Object.entries(items)){
   if(v.kind==='single')schedules.push({...v.row,id:k,locator:{kind:'single',id:k}});
   if(v.kind==='service'){schedules.push({id:k+':start',locator:{kind:'service',id:k,slot:'start'},timestamp:v.start,timeFixed:v.startFixed},{id:k+':end',locator:{kind:'service',id:k,slot:'end'},timestamp:v.end,timeFixed:v.endFixed});}
   if(v.kind==='page'&&v.active)for(const [slot,timestamp] of Object.entries(v.events.times))if(!v.events.retired.includes(slot))schedules.push({id:k+':'+slot,locator:{kind:'page',id:k,slot},timestamp,timeFixed:v.events.locked.includes(slot),done:v.events.completed.includes(slot)});
  }
  return {schema:a.schema,revision:a.rev,closed:a.closed===true,items,schedules,onlineOnly:true};
 }
 async function readWorkspace(t){
  const u=await session();if(!['master','member'].includes(u?.role))throw err('권한 확인','permission-denied');
  const includePrivate=u.role==='master',ctx=await domainContext(t),state=await readPlan(t,{includePrivate}),after=await domainContext(t),next=await session();
  if(!same(ctx,after)||u.uid!==next.uid||u.role!==next.role||u.memberId!==next.memberId)throw err('계정 또는 여행 변경 · 다시 조회하세요','plan-stale');
  const view=projectDomains(state,ctx,{includePrivate});
  // Expose only a safe trip overview to members, not the raw master booking data.
  const {name,start,end,status}=ctx.trip;
  return {...view,tripInfo:{name,start,end,status},extras:projectExtras(state.items),role:u.role,actorUid:u.uid,memberId:u.role==='member'?u.memberId:null,editable:!state.closed&&ctx.trip.archived!==true&&status!=='여행완료'};
 }
 const domains=createDomainAdapter({readPlan,context:domainContext,transact});
 const extras=createExtrasAdapter({db,f,session,readPlan,transact});
 const recovery=createPlanRecovery({db,f,session,readPlan,saveMemberExpense:extras.saveMemberExpense});
 return Object.freeze({readPlan,readWorkspace,...domains,...extras,...recovery,commit:async(t,req)=>transact(t,{...req,mode:'write',original:'',items:checkedItems(req.items)}),
  saveSchedule:async(t,req)=>transact(t,{...req,mode:'write',original:'',items:{[id(req.scheduleId)]:{kind:'single',row:row(req.input)}}}),
  applySchedulePatches:async(t,req)=>transact(t,{...req,mode:'patch',original:'',fields:patches(req.patches)}),
  undoSchedulePatches:async(t,req)=>transact(t,{...req,mode:'undo',original:id(req.originalOpId)})});
}
