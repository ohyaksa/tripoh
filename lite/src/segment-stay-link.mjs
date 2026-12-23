// Stable IDs, existing schedule schema. Explicit master-only actions; no private booking fields.
import {assertLink} from './route-plan.mjs';
const kinds=[['in','checkin','checkinTime','체크인'],['out','checkout','checkoutTime','체크아웃']];
const clock=v=>v===''||v==null?null:/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?v:(()=>{throw Error('숙박 일정 시간 확인');})();
function dayOf(trip,date){
 const n=1+(Date.parse(date+'T00:00:00Z')-Date.parse(trip.start+'T00:00:00Z'))/86400000;
 if(!Number.isInteger(n)||n<1||n>366||date>trip.end||new Date(Date.parse(date+'T00:00:00Z')).toISOString().slice(0,10)!==date)throw Error('숙박 날짜와 여행 기간 확인');
 return n;
}
function dateOf(trip,day){
 if(!Number.isInteger(day)||day<1||day>366)throw Error('숙박 일정 일차 확인');
 const v=new Date(Date.parse(trip.start+'T00:00:00Z')+(day-1)*86400000).toISOString().slice(0,10);
 dayOf(trip,v);return v;
}
export function stayScheduleIds(stay){
 if(stay?.kind!=='stay'||stay.archived||!/^[-_a-zA-Z0-9]{1,119}$/.test(stay.id))throw Error('활성 숙박 또는 연결 ID 확인');
 return kinds.map(([suffix])=>'stay-'+suffix+'-'+stay.id);
}
export function staySchedulePlan(stay,plan,trip){
 const ids=stayScheduleIds(stay),visit=plan.visits.find(v=>v.id===stay.segmentId&&!v.archived);
 if(!visit||!stay.name?.trim())throw Error('숙소명과 방문 구간을 확인하세요.');
 if(stay.checkout<stay.checkin||stay.checkout===stay.checkin&&stay.checkinTime&&stay.checkoutTime&&stay.checkoutTime<stay.checkinTime)throw Error('숙박 날짜 순서 확인');
 return kinds.map(([,date,time,label],i)=>{
  const row={id:ids[i],day:dayOf(trip,stay[date]),time:clock(stay[time])??'',place:stay.name+' · '+label,category:'숙박',budgetCategory:'숙박비',budget:0,guideStage:date,destinationId:visit.destinationId,visitId:visit.id,done:false};
  if(row.place.length>160)throw Error('숙소 일정 제목 길이 확인');
  assertLink(row,plan,trip);return row;
 });
}
const norm=s=>String(s??'').trim().replace(/\s+/g,' ').toLowerCase();
function verified(existing,wanted){
 if(!existing)return;
 if(existing.archived||existing.category!=='숙박'||existing.guideStage!==wanted.guideStage||existing.visitId!==wanted.visitId||existing.destinationId!==wanted.destinationId||existing.arrival)throw Error('기존 연결 일정 상태 또는 방문 구간 확인 · 원본을 변경하지 않았습니다.');
}
export function stayScheduleChanges(stay,plan,trip,schedules){
 const desired=staySchedulePlan(stay,plan,trip),ids=new Set(desired.map(r=>r.id));
 return desired.flatMap(w=>{
  const existing=schedules.find(r=>r.id===w.id);verified(existing,w);
  const duplicates=schedules.filter(r=>!r.archived&&!ids.has(r.id)&&r.category==='숙박'&&r.day===w.day&&(norm(r.place)===norm(w.place)||norm(r.place)===norm(stay.name)));
  if(duplicates.length)throw Error('같은 숙소 일정이 이미 있어 중복 등록을 중단했습니다. 기존 일정을 확인하세요.');
  if(!existing)return [{id:w.id,create:w}];
  if(existing.day===w.day&&(existing.time??'')===w.time)return [];
  if(existing.done||existing.timeFixed)throw Error('방문 완료 또는 시간 고정 숙박 일정은 자동 변경할 수 없습니다.');
  return [{id:w.id,patch:{day:w.day,time:w.time}}];
 });
}
export function stayFromSchedules(stay,plan,trip,schedules){
 const desired=staySchedulePlan(stay,plan,trip),rows=desired.map(w=>{const r=schedules.find(s=>s.id===w.id);if(!r)throw Error('체크인·체크아웃 연결 일정을 먼저 생성하세요.');verified(r,w);assertLink(r,plan,trip);return r;});
 const result={...stay,checkin:dateOf(trip,rows[0].day),checkout:dateOf(trip,rows[1].day),checkinTime:clock(rows[0].time),checkoutTime:clock(rows[1].time)};
 if(result.checkout<result.checkin||result.checkout===result.checkin&&result.checkinTime&&result.checkoutTime&&result.checkoutTime<result.checkinTime)throw Error('체크아웃이 체크인보다 빠릅니다.');
 return result;
}
