// Strict source-derived public schedule projection. No bookings, references,
// amounts, memo, addresses, coordinates, private record or operation fields.
import {staySlots} from './plan-vnext-stay.mjs';
export const MAX_PUBLIC_SOURCES=400,MAX_PUBLIC_ROWS=400,MAX_PUBLIC_PHOTOS=20;
const pick=(v,keys)=>Object.fromEntries(keys.map(k=>[k,v[k]]));
export function publicScheduleSource(v){
 if(v?.kind==='single')return {...pick(v.row,['day','time','place','category']),budget:0};
 if(v?.kind==='domainPublic'){
  const s=v.data.service,w=v.data.waypoint;
  if(s?.kind==='stay')return {kind:'stay',...pick(s,['name','checkin','checkout','checkinTime','checkoutTime']),stayPlan:s.stayPlan?pick(s.stayPlan,['morning','evening']):null};
  if(s?.kind==='transport')return {kind:'transport',departure:pick(s.departure,['date','time']),arrival:pick(s.arrival,['date','time'])};
  if(w&&!w.scheduleId&&(w.scheduleId===null||w.scheduleId==='')&&w.date)return {kind:'waypoint',...pick(w,['name','date','time'])};
 }
 if(v?.kind==='service')return {kind:'block',start:v.start,end:v.end};
 if(v?.kind==='page'&&v.active)return {kind:'blockPage',times:Object.fromEntries(Object.entries(v.events.times).filter(([slot])=>!v.events.retired.includes(slot)))};
 return null;
}
const dayMs=86400000;
function utcDate(t){if(typeof t?.toDate!=='function')throw Error('연동 일정 시간 확인');const d=t.toDate();return [d.toISOString().slice(0,10),d.toISOString().slice(11,16)];}
export function expandPublicSchedule(p,trip){
 if(!p.kind)return [p];
 const rows=[],add=(date,time,place,category)=>{if(!date)return;const day=1+(Date.parse(date+'T00:00:00Z')-Date.parse(trip.start+'T00:00:00Z'))/dayMs;if(!Number.isInteger(day))throw Error('공유 일차 확인');rows.push({day,time:time??'',place,category,budget:0});};
 if(p.kind==='stay'){for(const x of staySlots({...p,stayPlan:p.stayPlan??undefined}))add(x.date,x.time,p.name+' · '+x.label,'숙박');}
 else if(p.kind==='transport'){add(p.departure.date,p.departure.time,'출발','교통');add(p.arrival.date,p.arrival.time,'도착','교통');}
 else if(p.kind==='waypoint')add(p.date,p.time,p.name,'경유지');
 else if(p.kind==='block')for(const [label,t] of [['연동 일정 시작 (UTC)',p.start],['연동 일정 종료 (UTC)',p.end]]){const [d,c]=utcDate(t);add(d,c,label,'연동');}
 else if(p.kind==='blockPage'){for(const t of Object.values(p.times)){const [d,c]=utcDate(t);add(d,c,'연동 일정 (UTC)','연동');}}
 else throw Error('공유 일정 형식 확인');
 return rows;
}
export function preparePublicScheduleSources(items,trip){
 const sources=items.map(x=>({id:x.id,data:publicScheduleSource(x.data)})).filter(x=>x.data).sort((a,b)=>a.id.localeCompare(b.id));
 if(sources.length>MAX_PUBLIC_SOURCES||sources.reduce((n,x)=>n+expandPublicSchedule(x.data,trip).length,0)>MAX_PUBLIC_ROWS)throw Error('공유 일정 수 한도 · 자료 보존');
 return sources;
}
export function expandPublicSchedules(sources,trip){
 if(sources.length>MAX_PUBLIC_SOURCES)throw Error('공유 일정 수 한도');
 const rows=sources.flatMap(x=>expandPublicSchedule(x,trip));if(rows.length>MAX_PUBLIC_ROWS)throw Error('공유 일정 수 한도');
 return rows.sort((a,b)=>a.day-b.day||a.time.localeCompare(b.time)||a.place.localeCompare(b.place));
}
