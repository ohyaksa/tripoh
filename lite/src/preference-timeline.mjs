import {routeFocus} from './route-time.mjs';
import {destinationProfile} from './overseas-tools.mjs';
import {daysBetween,calendarDate,timeBand,orderedSchedules,displayStatus} from './travel-home.mjs';
export function tripClock(trip,prefs,now=new Date()){
 const zone=prefs.timeBasis==='destination'?(trip.route?trip.localZone:['domestic','kr'].includes(trip.scope)?'Asia/Seoul':destinationProfile(trip).zone):null;
 if(zone){try{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {...(trip.route?{epoch:now.getTime()}:{}),date:p.year+'-'+p.month+'-'+p.day,minute:+p.hour*60 + +p.minute,time:p.hour+':'+p.minute,label:'여행지 시각 ('+zone+')'};}catch{}}
 return {...(trip.route?{epoch:now.getTime()}:{}),date:calendarDate(now),minute:now.getHours()*60+now.getMinutes(),time:String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),label:prefs.timeBasis==='destination'?'여행지 시각 미확인 · 기기 시각':'기기 시각'};
}
export const timed=s=>timeBand(s.time)!=='시간 미정';
export const minute=s=>timed(s)?Number(s.time.slice(0,2))*60+Number(s.time.slice(3,5)):null;
export function dayGroups(rows,day,prefs){
 const all=orderedSchedules(rows).filter(s=>s.day===day),untimed=all.filter(s=>!timed(s)),known=all.filter(timed);
 const groups=prefs.timeline==='split'?[{band:'오전',rows:known.filter(s=>minute(s)<720)},{band:'오후',rows:known.filter(s=>minute(s)>=720)}]:[{band:'하루 전체',rows:known}];
 if(untimed.length){const u={band:'시간 미정',rows:untimed};if(prefs.untimed==='top')groups.unshift(u);else groups.push(u);}
 return groups;
}
export function entryDay(trip,clock,prefs,count){
 if(prefs.entryDay==='all')return 'all';if(prefs.entryDay==='first')return '1';
 const d=daysBetween(trip.start,clock.date)+1;return String(d>=1&&d<=count?d:1);
}
export function todayFocus(trip,rows,clock,prefs){
 const day=daysBetween(trip.start,clock.date)+1;
 if(trip.status==='여행완료'||clock.date<trip.start||clock.date>trip.end||!Number.isInteger(day))return {day:null,prior:[],next:[]};
 if(clock.epoch!=null&&rows.some(s=>s.routeZone)){
  const {timed}=routeFocus(rows,clock.epoch);
  return {day,prior:+prefs.previousCount?timed.filter(s=>s.routeInstant<clock.epoch).slice(-Number(prefs.previousCount)):[],next:timed.filter(s=>s.routeInstant>=clock.epoch&&!s.done).slice(0,Number(prefs.nextCount))};
 }
 const list=orderedSchedules(rows).filter(s=>s.day===day&&timed(s));
 const prior=Number(prefs.previousCount),next=Number(prefs.nextCount);
 return {day,prior:prior?list.filter(s=>minute(s)<=clock.minute).slice(-prior):[],next:next?list.filter(s=>minute(s)>clock.minute&&s.done!==true).slice(0,next):[]};
}
export function nextPlannedAt(trip,rows,clock){
 if(trip.archived||trip.status==='여행완료'||clock.date>trip.end)return null;
 if(clock.epoch!=null&&rows.some(s=>s.routeZone))return routeFocus(rows,clock.epoch).next??null;
 const day=daysBetween(trip.start,clock.date)+1,last=daysBetween(trip.start,trip.end)+1;
 return orderedSchedules(rows).find(s=>s.done!==true&&timed(s)&&s.day>=1&&s.day<=last&&(s.day>day||s.day===day&&minute(s)>=clock.minute))??null;
}

// Presentation only: never mutate persisted trip status or schedule completion.
export function travelPresentation(trip,clock){
 const state=displayStatus(trip,clock.date),total=Math.max(1,daysBetween(trip.start,trip.end)+1||1),day=daysBetween(trip.start,clock.date)+1;
 const tone=state==='여행완료'?'complete':state==='완료 대기중'?'review':state==='여행중'?'during':'planned';
 const gap=daysBetween(clock.date,trip.start);
 return {state,tone,total,day:tone==='during'?day:null,label:tone==='during'?day+'/'+total+'일차':tone==='planned'?(Number.isFinite(gap)?'D-'+Math.max(0,gap):'출발일 확인'):tone==='review'?'마무리 중':'완료'};
}
export function todayCardStates(trip,rows,clock){
 const p=travelPresentation(trip,clock),states=new Map();if(p.tone!=='during')return states;
 const today=orderedSchedules(rows).filter(s=>s.day===p.day&&!s.archived);
 if(clock.epoch!=null&&rows.some(s=>s.routeZone)){
  const {next}=routeFocus(rows,clock.epoch);
  for(const s of today)states.set(s.id,s.done||Number.isFinite(s.routeInstant)&&s.routeInstant<clock.epoch?'past':s.id===next?.id?'next':'later');
  return states;
 }
 const next=today.find(s=>s.done!==true&&timed(s)&&minute(s)>=clock.minute);
 for(const s of today)states.set(s.id,s.done===true||timed(s)&&minute(s)<clock.minute?'past':s.id===next?.id?'next':'later');
 return states;
}
