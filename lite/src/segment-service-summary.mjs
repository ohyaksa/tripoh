// TO-DEC-010-DEV08-002 A. Only transport/stay schedule, place and local time.
import {label,validId} from './route-plan.mjs';
import {TRANSPORT_TYPES,STAY_TYPES} from './segment-services.mjs';
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>{if(!plain(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw Error('서비스 요약 형식 확인');};
const ordered=v=>Array.isArray(v)?v.map(ordered):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const same=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
const day=v=>v===null||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const time=v=>v===null||typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const str=(v,n)=>typeof v==='string'&&v.length<=n;
export function serviceSummary(r){
 if(r.archived||r.kind==='reservation')return null;
 const {id,segmentId,kind,type}=r;
 if(kind==='transport')return {id,segmentId,kind,type,departure:{destinationId:r.departure.destinationId,date:r.departure.date,time:r.departure.time},arrival:{destinationId:r.arrival.destinationId,date:r.arrival.date,time:r.arrival.time}};
 if(kind==='stay')return {id,segmentId,kind,type,name:r.name,checkin:r.checkin,checkout:r.checkout,checkinTime:r.checkinTime,checkoutTime:r.checkoutTime};
 throw Error('서비스 종류 확인');
}
export const serviceSummaries=records=>records.map(serviceSummary).filter(Boolean);
export function readServiceSummaries(ids,docs,plan){
 if(!Array.isArray(ids)||ids.length>300||new Set(ids).size!==ids.length||ids.some(x=>!validId(x))||!Array.isArray(docs)||docs.length!==ids.length)throw Error('서비스 요약 누락 또는 중복');
 const by=new Map(docs.map(r=>[r.id,r])),visits=new Map(plan.visits.map(v=>[v.id,v])),ds=new Set(plan.destinations.filter(d=>!d.archived).map(d=>d.id));
 return ids.map(id=>{
  const r=by.get(id),v=visits.get(r?.segmentId);
  if(!r||!v||v.archived)throw Error('서비스 요약 구간 확인');
  const common=['id','segmentId','kind','type'];
  if(r.kind==='transport'){
   exact(r,[...common,'departure','arrival']);
   if(!TRANSPORT_TYPES.includes(r.type))throw Error('교통 요약 유형 확인');
   for(const e of [r.departure,r.arrival]){exact(e,['destinationId','date','time']);if(!(e.destinationId===null||ds.has(e.destinationId))||!day(e.date)||!time(e.time))throw Error('출도착 요약 확인');}
  }else if(r.kind==='stay'){
   exact(r,[...common,'name','checkin','checkout','checkinTime','checkoutTime']);
   if(!STAY_TYPES.includes(r.type)||!str(r.name,200)||!r.checkin||!r.checkout||!day(r.checkin)||!day(r.checkout)||r.checkin>r.checkout||!time(r.checkinTime)||!time(r.checkoutTime))throw Error('숙박 요약 확인');
  }else throw Error('예약 상세는 공유하지 않습니다.');
  return r;
 });
}
export function assertSummaryProjection(ids,docs,plan,records){
 const actual=readServiceSummaries(ids,docs,plan),expected=serviceSummaries(records);
 if(!same([...actual].sort((a,b)=>a.id.localeCompare(b.id)),[...expected].sort((a,b)=>a.id.localeCompare(b.id))))throw Error('교통·숙박 요약과 원본 불일치');
 return actual;
}
const names={car:'자동차',air:'항공기',train:'기차',bus:'버스',ship:'선박',walk:'도보',camper:'캠핑카',other:'기타',hotel:'호텔·리조트·모텔',rental:'펜션·에어비앤비',transport:'운송수단'};
export function summaryViews(rows,plan){
 const ds=new Map(plan.destinations.map(d=>[d.id,label(d)])),vs=new Map(plan.visits.map(v=>[v.id,v]));
 return rows.map(r=>{
  const v=vs.get(r.segmentId),segment=ds.get(v.destinationId)||'여행지 미정';
  return r.kind==='transport'?{kind:r.kind,type:r.type,segment,fromPlace:ds.get(r.departure.destinationId)||'미정',toPlace:ds.get(r.arrival.destinationId)||'미정',startDate:r.departure.date,endDate:r.arrival.date,startTime:r.departure.time,endTime:r.arrival.time,name:''}:
   {kind:r.kind,type:r.type,segment,fromPlace:'',toPlace:'',startDate:r.checkin,endDate:r.checkout,startTime:r.checkinTime,endTime:r.checkoutTime,name:r.name};
 });
}
export function safeSummaryViews(rows){
 if(!Array.isArray(rows)||rows.length>300)throw Error('교통·숙박 요약 수 확인');
 return rows.map(r=>{
  const transport=r?.kind==='transport';
  if(!transport&&r?.kind!=='stay'||!(transport?TRANSPORT_TYPES:STAY_TYPES).includes(r.type)||!str(r.segment,410)||!day(r.startDate)||!day(r.endDate)||!time(r.startTime)||!time(r.endTime))throw Error('교통·숙박 오프라인 요약 확인');
  if(transport&&(!str(r.fromPlace,410)||!str(r.toPlace,410))||!transport&&!str(r.name,200))throw Error('요약 장소 확인');
  // Explicit allowlist; never copy arbitrary keys, booking identifiers, price or memo.
  return {kind:r.kind,type:r.type,segment:r.segment,fromPlace:transport?r.fromPlace:'',toPlace:transport?r.toPlace:'',startDate:r.startDate,endDate:r.endDate,startTime:r.startTime,endTime:r.endTime,name:transport?'':r.name};
 });
}
export function mountServiceSummaries(parent,rows){
 if(!rows?.length)return;
 const add=(p,t,v)=>{const e=document.createElement(t);if(v!=null)e.textContent=v;p.append(e);return e;};
 const panel=add(parent,'details');panel.className='service-summary-list';add(panel,'summary','교통·숙박 요약 ('+rows.length+')');
 const when=(d,t)=>[d||'날짜 미정',t||'시각 미정'].join(' ');
 for(const r of safeSummaryViews(rows)){
  const a=add(panel,'article');add(a,'strong',(r.kind==='transport'?'교통':'숙박')+' · '+(names[r.type]||r.type)+' · '+r.segment);
  if(r.kind==='transport'){add(a,'p','출발 '+r.fromPlace+' · '+when(r.startDate,r.startTime));add(a,'p','도착 '+r.toPlace+' · '+when(r.endDate,r.endTime));}
  else{if(r.name)add(a,'p',r.name);add(a,'p','체크인 '+when(r.startDate,r.startTime));add(a,'p','체크아웃 '+when(r.endDate,r.endTime));}
 }
 return panel;
}
