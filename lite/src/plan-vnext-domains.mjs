// G2-02: opt-in domain adapter using existing validated segment records.
// No legacy writes, no automatic expenses, no implicit production activation.
import {normalizeServices} from './segment-service-records.mjs';
import {normalizeWaypoints} from './segment-waypoints.mjs';
import {serviceSummary} from './segment-service-summary.mjs';
import {bookingSummary} from './segment-booking-summary.mjs';
import {staySchedulePlan} from './segment-stay-link.mjs';
import {currencies,dayDate} from './route-plan.mjs';
import {instants} from './route-time.mjs';
import {staySlots,validateStayPlan} from './plan-vnext-stay.mjs';

const days=86400000;
const checkId=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,74}$/.test(x))throw Error('신규 서비스 ID 확인');return x;};
const rejectDuration=x=>{if(!x||typeof x!=='object')return;if(['durationMinutes','bufferMinutes'].some(k=>Object.hasOwn(x,k)))throw Error('체류·여유시간 필드는 허용되지 않습니다.');for(const v of Object.values(x))if(v&&typeof v==='object')rejectDuration(v);};
const key=r=>'d_'+checkId(r.id);
const publicKey=r=>'u_'+key(r);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const local=(d,t,z)=>{if(d&&t&&z&&instants(d,t,z).length!==1)throw Error('현지 시각 중복 또는 존재하지 않는 시각 확인');};
const day=(trip,d)=>1+(Date.parse(d+'T00:00:00Z')-Date.parse(trip.start+'T00:00:00Z'))/days;

export function domainProjection(r){
 if(r.kind==='waypoint'){const {memo,...rest}=r;return {service:null,booking:null,waypoint:rest};}
 const service=serviceSummary(r);if(r.kind==='stay'&&r.stayPlan)service.stayPlan=r.stayPlan;
 return {service,booking:bookingSummary(r),waypoint:null};
}
export function domainItems(rows){return Object.fromEntries(rows.flatMap(r=>{const data=domainProjection(r);return [[key(r),{kind:'domain',data:r}],[publicKey(r),{kind:data.service||data.booking||data.waypoint?'domainPublic':'domainHidden',source:key(r),data}]];}));}
export function normalizeDomainChanges(incoming,previous,plan,trip,schedules){
 if(!Array.isArray(incoming)||!incoming.length||incoming.length>8)throw Error('한 번에 서비스 1~8개 확인');
 const all=new Map(previous.map(r=>[r.id,r])),seen=new Set();
 for(const r of incoming){rejectDuration(r);checkId(r.id);
  if(seen.has(r.id)||r.archived!==false)throw Error('중복 또는 보관 자료 확인');seen.add(r.id);
  const old=all.get(r.id);
  if(old&&(old.kind!==r.kind||old.segmentId!==r.segmentId||old.kind==='reservation'&&old.type!==r.type))throw Error('기존 자료 식별자·예약 유형 변경 불가');
  all.set(r.id,old?.stayPlan&&!Object.hasOwn(r,'stayPlan')?{...r,stayPlan:old.stayPlan}:r);
 }
 const combined=[...all.values()],services=normalizeServices(combined.filter(r=>r.kind!=='waypoint').map(({stayPlan,...r})=>r),plan,trip,currencies).map(r=>{const p=all.get(r.id).stayPlan;if(p!==undefined){if(r.kind!=='stay'||!p)throw Error('숙박 일정 연결 형식 확인');return {...r,stayPlan:p};}return r;});
 const scheduleMap=new Map(schedules.filter(s=>s.locator?.kind==='single').map(s=>[s.id,s]));
 const waypoints=normalizeWaypoints(combined.filter(r=>r.kind==='waypoint').map(({kind,waypointKind,...r})=>({...r,kind:waypointKind,durationMinutes:null})),plan,trip,[...scheduleMap.values()]).map(({kind,durationMinutes,...r})=>({...r,kind:'waypoint',waypointKind:kind}));
 const byVisit=new Map(plan.visits.map(v=>[v.id,v])),byDest=new Map(plan.destinations.map(d=>[d.id,d]));
 for(const r of [...services,...waypoints]){
  const v=byVisit.get(r.segmentId),z=byDest.get(v.destinationId)?.zone;
  if(r.kind==='stay'){staySchedulePlan(r,plan,trip);local(r.checkin,r.checkinTime,z);local(r.checkout,r.checkoutTime,z);validateStayPlan(r,previous.find(x=>x.id===r.id),z);}
  if(r.kind==='transport')for(const e of [r.departure,r.arrival]){if(e.time&&!e.date)throw Error('교통 날짜 확인');local(e.date,e.time,byDest.get(e.destinationId)?.zone);}
  if(r.kind==='waypoint'){local(r.date,r.time,z);if(r.scheduleId){const s=scheduleMap.get(r.scheduleId);if(!s||s.visitId!==r.segmentId||r.date&&dayDate(trip,s.day)!==r.date)throw Error('경유지 연결 일정의 구간·날짜 확인');}}
 }
 const normalized=new Map([...services,...waypoints].map(r=>[r.id,r]));
 return incoming.map(r=>normalized.get(r.id));
}
// Read-only schedule rows, not a second persisted schedule. Fixed/complete slots
// will be linked to the bounded block model before enabling these in the UI.
export function domainRows(projections,plan,trip){
 const visit=new Map(plan.visits.map(v=>[v.id,v])),dest=new Map(plan.destinations.map(d=>[d.id,d]));
 const rows=[];
 const add=(r,slot,date,time,place,destinationId,category)=>{if(!date)return;const zone=dest.get(destinationId)?.zone??null;rows.push({id:'d_'+r.id+':'+slot,locator:{kind:'domain',id:'d_'+r.id,slot},day:day(trip,date),date,time:time??'',place,category,visitId:r.segmentId,destinationId,zone,readOnly:true,budget:0});};
 for(const p of projections){
  const r=p.service,w=p.waypoint;
  if(r?.kind==='stay'){
   const v=visit.get(r.segmentId);
   staySchedulePlan({...r,archived:false},plan,trip);
   for(const slot of staySlots(r)){add(r,slot.slot,slot.date,slot.time,r.name+' · '+slot.label,v.destinationId,'숙박');Object.assign(rows.at(-1),{timeFixed:slot.timeFixed,done:slot.done,groupId:'d_'+r.id,stateKey:slot.stateKey});}
  }else if(r?.kind==='transport'){for(const [slot,e] of [['departure',r.departure],['arrival',r.arrival]])add(r,slot,e.date,e.time,slot==='departure'?'출발':'도착',e.destinationId,'교통');}
  else if(w&&!w.scheduleId){add(w,'waypoint',w.date,w.time,w.name,visit.get(w.segmentId)?.destinationId,'경유지');}
 }
 return rows;
}
// One canonical snapshot feeds both the domain editor and the combined workspace.
export function projectDomains(planData,ctx,{includePrivate=false}={}){
 const projections=Object.values(planData.items).filter(x=>x.kind==='domainPublic'||includePrivate&&x.kind==='domainHidden').map(x=>x.data);
  const privateRecords=includePrivate?Object.values(planData.items).filter(x=>x.kind==='domain').map(x=>x.data):undefined;
  const rows=domainRows(projections,ctx.plan,ctx.trip);
  return {revision:planData.revision,...(includePrivate?{trip:ctx.trip,plan:ctx.plan}:{}),projections,rows,schedules:[...planData.schedules,...rows],...(includePrivate?{privateRecords}:{}),onlineOnly:true};
}
export function createDomainAdapter({readPlan,context,transact}){
 async function readDomains(t,{includePrivate=false}={}){
  const ctx=await context(t),planData=await readPlan(t,{includePrivate}),after=await context(t);
  if(!same(ctx.trip,after.trip)||!same(ctx.plan,after.plan))throw Error('여행 경로 변경 · 다시 조회하세요');
  return projectDomains(planData,ctx,{includePrivate});
 }
 async function saveDomains(t,req){
  const ctx=await context(t),state=await readPlan(t,{includePrivate:true}),prior=Object.values(state.items).filter(x=>x.kind==='domain').map(x=>x.data);
  const rows=normalizeDomainChanges(req.records,prior,ctx.plan,ctx.trip,state.schedules);
  for(const r of rows){const old=prior.find(x=>x.id===r.id);if(old?.kind==='waypoint'&&old.scheduleId){const linked=state.schedules.find(s=>s.id===old.scheduleId);if((linked?.timeFixed||linked?.done)&&['date','time','scheduleId','name'].some(k=>r[k]!==old[k]))throw Error('고정·완료 경유지 일정 보호');}}
  const {id,...legacy}=ctx.trip;
  return transact(t,{...req,mode:'write',original:'',items:domainItems(rows),expectedLegacy:legacy});
 }
 // All isolated input routes call the same command.
 return Object.freeze({readDomains,saveDomains,saveFromRoute:saveDomains,saveFromSchedule:saveDomains,saveFromService:saveDomains});
}
