import {visitConfirmed} from './multi-destination.mjs';
import {dayDate,label} from './route-plan.mjs';
const formats=new Map(),cache=new Map();
export function wallTime(ms,zone){
 if(!formats.has(zone))formats.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
 const p=Object.fromEntries(formats.get(zone).formatToParts(ms).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
// Keep zero or both solutions at DST transitions. Never choose one silently.
export function instants(date,time,zone){
 if(!zone||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return [];
 const wall=date+'T'+time,key=wall+' '+zone;
 if(cache.has(key))return cache.get(key);
 const base=Date.parse(wall+'Z'),offsets=new Set();
 for(const hours of [-36,0,36]){
  const at=base+hours*3600000;
  offsets.add(Date.parse(wallTime(at,zone)+'Z')-at);
 }
 const result=Object.freeze([...offsets].map(o=>base-o).filter(t=>wallTime(t,zone)===wall).sort((a,b)=>a-b));
 if(cache.size>2048)cache.clear();cache.set(key,result);
 return result;
}
export function localRows(trip,plan,schedules){
 const map=new Map(plan.destinations.map(d=>[d.id,d]));
 return schedules.map(s=>{
  const d=map.get(s.destinationId);
  if(!d)return s;
  const date=dayDate(trip,s.day),times=instants(date,s.time,d.zone);
  const dest=map.get(s.arrival?.destinationId);
  const arrivalTimes=dest&&instants(s.arrival.date,s.arrival.time,dest.zone);
  const arrivalLabel=dest?'도착 · '+label(dest)+' '+s.arrival.date+' '+s.arrival.time+' '+(dest.zone??'시간대 미정'):'';
  return {...s,arrivalLabel,arrivalZone:dest?.zone,arrivalInstant:arrivalTimes?.length===1?arrivalTimes[0]:null,routePlace:label(d),routeCountry:d.countryCode,routeScope:d.countryCode==='KR'?'domestic':'overseas',routeZone:d.zone,routeDate:date,routeInstant:times.length===1?times[0]:null,
   routeWarning:!s.time?'시간 미정':!d.zone?'시간대 미정':times.length>1?'서머타임 중복 시각':!times.length?'존재하지 않는 현지 시각':''};
 });
}
export function routeFocus(rows,now=Date.now()){
 const timed=rows.filter(s=>!s.archived&&Number.isFinite(s.routeInstant)).sort((a,b)=>a.routeInstant-b.routeInstant);
 const after=timed.find(s=>!s.done&&s.routeInstant>=now);
 return {previous:timed.filter(s=>s.routeInstant<now).at(-1),next:after,timed};
}
export function zoneAt(plan,rows,now=Date.now()){
 const {previous,next}=routeFocus(rows,now);
 if(previous?.arrivalInstant!=null&&previous.arrivalInstant<=now)return previous.arrivalZone;
 const d=previous??next;
 if(d)return d.routeZone;
 const zones=new Set(plan.visits.filter(v=>!v.archived&&v.start&&v.end&&visitConfirmed(v)).map(v=>{
  const z=plan.destinations.find(d=>d.id===v.destinationId)?.zone;
  const day=z&&wallTime(now,z).slice(0,10);return day&&v.start<=day&&v.end>=day?z:null;
 }).filter(Boolean));
 if(zones.size===1)return [...zones][0];
 const known=new Set(plan.destinations.filter(d=>!d.archived).map(d=>d.zone));
 return known.size===1?[...known][0]:null;
}
export function renderConnections(root,rows){
 const {timed}=routeFocus(rows);
 const moves=timed.slice(1).map((s,i)=>[timed[i],s]).filter(([a,b])=>a.destinationId!==b.destinationId);
 if(!moves.length)return;
 const details=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='이동 전후 현지 시각 · '+moves.length+'구간';details.append(summary);
 for(const [a,b] of moves){
  const line=document.createElement('p');
  const local=s=>s.routePlace+' '+s.routeDate.slice(5)+' '+s.time+' ('+s.routeZone+')';
  line.textContent=local(a)+' → '+local(b)+' · 일정 간격 '+(b.routeInstant-a.routeInstant)/60000+'분';details.append(line);
 }
 root.append(details);
}
