// V34 new-travel release UX, no inference of a stored status.
export const statusLabel=s=>s==='완료대기중'?'완료 대기중':s;
export function filterTrips(rows,{scope='all',year='all',status='all',group='all',today=null}={}){
 return rows.filter(t=>!t.archived&&(scope==='all'||(scope==='domestic'?['domestic','kr'].includes(t.scope):['overseas','global'].includes(t.scope)))&&(year==='all'||String(t.start).slice(0,4)===year)&&(status==='all'||(today?displayStatus(t,today):statusLabel(t.status))===status)&&(group==='all'||t.groupId===group)).sort((a,b)=>String(b.start).localeCompare(String(a.start))||String(a.name).localeCompare(String(b.name),'ko'));
}
export function tripDay(start,day){const d=new Date(start+'T00:00:00Z');if(!Number.isInteger(day)||day<1||!Number.isFinite(d.getTime()))return '';d.setUTCDate(d.getUTCDate()+day-1);return d.toISOString().slice(2,10).replaceAll('-','/')+' ('+['일','월','화','수','목','금','토'][d.getUTCDay()]+')';}
export function timeBand(time){if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return '시간 미정';return Number(time.slice(0,2))<12?'오전':'오후';}
export function expenseSeed(schedule){return {stage:'여행중',scheduleId:schedule.id,cat:schedule.budgetCategory,place:schedule.place,amount:0,memo:''};}

// Display state is derived from device-local calendar; completed remains authoritative. No writes.
export function calendarDate(now=new Date()){return now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');}
export function displayStatus(t,today=calendarDate()){if(t.status==='여행완료')return t.status;if(!/^\d{4}-\d{2}-\d{2}$/.test(t.start??'')||!/^\d{4}-\d{2}-\d{2}$/.test(t.end??''))return statusLabel(t.status);return today<t.start?'계획중':today>t.end?'완료 대기중':'여행중';}
export function daysBetween(a,b){return Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);}
const minutes=s=>timeBand(s)==='시간 미정'?null:Number(s.slice(0,2))*60+Number(s.slice(3,5));
export const orderedSchedules=rows=>rows.filter(s=>s.archived!==true).slice().sort((a,b)=>a.day-b.day||String(a.time).localeCompare(String(b.time))||String(a.id).localeCompare(String(b.id)));
export function nearbySchedules(trip,rows,now=new Date()){const today=now.date??calendarDate(now),day=daysBetween(trip.start,today)+1;if(day<1||today>trip.end)return [];const min=now.minute??(now.getHours()*60+now.getMinutes());if(trip.route&&now.epoch!=null&&rows.some(s=>s.routeZone))return rows.filter(s=>!s.archived&&Number.isFinite(s.routeInstant)).sort((a,b)=>Math.abs(now.epoch-a.routeInstant)-Math.abs(now.epoch-b.routeInstant)).slice(0,3);return orderedSchedules(rows).filter(s=>s.day===day&&minutes(s.time)!==null).sort((a,b)=>Math.abs(minutes(a.time)-min)-Math.abs(minutes(b.time)-min)||String(a.time).localeCompare(String(b.time))).slice(0,3);}
export function briefingSchedules(trip,rows,now=new Date()){const today=now.date??calendarDate(now),day=daysBetween(trip.start,today)+1,sorted=orderedSchedules(rows);if(today<trip.start)return day>=-6?sorted.slice(0,2).map((s,i)=>({s,label:i?'두번째 일정':'첫 일정'})):[];if(today>trip.end)return [];const min=now.minute??(now.getHours()*60+now.getMinutes()),timed=sorted.filter(s=>minutes(s.time)!==null);const before=timed.filter(s=>s.day<day||s.day===day&&minutes(s.time)<=min).at(-1),after=timed.find(s=>!s.done&&(s.day>day||s.day===day&&minutes(s.time)>min));return [{s:before,label:'직전 일정'},{s:after,label:'다음 일정'}].filter(x=>x.s);}
export function briefingTrip(rows,now=new Date()){
 const today=typeof now==='function'?now:()=>calendarDate(now);
 const candidates=rows.filter(t=>!t.archived&&t.status!=='여행완료'&&/^\d{4}-\d{2}-\d{2}$/.test(t.start??'')&&/^\d{4}-\d{2}-\d{2}$/.test(t.end??'')&&t.start<=t.end).map(t=>({t,date:today(t)})).filter(({t,date})=>daysBetween(date,t.start)<=7);
 const rank=({t,date})=>date>t.end?2:date<t.start?1:0;
 return candidates.sort((a,b)=>rank(a)-rank(b)||(rank(a)===2?String(b.t.end).localeCompare(String(a.t.end)):String(a.t.start).localeCompare(String(b.t.start)))||String(a.t.id).localeCompare(String(b.t.id)))[0]?.t??null;
}

// Exact V1.5 region groups. Existing custom region values remain selectable on edit.
export const KR_SUBREGIONS=Object.freeze(['강원도','수도권','충청권','전라도','경상도','제주도']);
export const GLOBAL_SUBREGIONS=Object.freeze(['일본','중국','아시아','유럽','북아메리카','남아메리카','오세아니아','아프리카']);
export const regionOptions=scope=>['domestic','kr'].includes(scope)?KR_SUBREGIONS:GLOBAL_SUBREGIONS;

export function nextPlannedSchedule(trip,rows,now=new Date()){const today=calendarDate(now);if(trip.archived||trip.status==='여행완료'||today>trip.end)return null;const day=daysBetween(trip.start,today)+1,minute=now.getHours()*60+now.getMinutes();const last=daysBetween(trip.start,trip.end)+1;return orderedSchedules(rows).find(s=>s.done!==true&&Number.isInteger(s.day)&&s.day>=1&&s.day<=last&&minutes(s.time)!==null&&(s.day>day||s.day===day&&minutes(s.time)>=minute))??null;}

// v0.1 home sections: read-only projections of existing trip records.
export function homeTripSections(rows,now=new Date()){
 const today=typeof now==='function'?now:()=>calendarDate(now);
 const recent=filterTrips(rows);
 const upcoming=recent.filter(t=>t.status!=='여행완료'&&t.start>=today(t)).sort((a,b)=>String(a.start).localeCompare(String(b.start))||String(a.id).localeCompare(String(b.id)))[0]??null;
 const completed=recent.filter(t=>t.status==='여행완료').sort((a,b)=>String(b.end).localeCompare(String(a.end))||String(a.id).localeCompare(String(b.id)))[0]??null;
 return {upcoming,completed,recent:recent.slice(0,3),domestic:recent.filter(t=>['domestic','kr'].includes(t.scope)).slice(0,2),overseas:recent.filter(t=>['overseas','global'].includes(t.scope)).slice(0,1)};
}
