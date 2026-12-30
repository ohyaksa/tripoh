// G2-005: single canonical stay record with bounded generated slots.
// Existing long stays without a slot plan remain endpoint-only and unmodified.
import {instants} from './route-time.mjs';
export const MAX_LINKED_STAY_NIGHTS=14;
const DAY=86400000;
export const EMPTY_SLOT_MASK='0'.repeat(28);
const STATE_KEYS=['checkin','checkout',...Array.from({length:13},(_,i)=>['d'+(i+1)+'m','d'+(i+1)+'e']).flat()];
const maskOk=m=>typeof m==='string'&&/^[01]{28}$/.test(m);
export const slotMarked=(mask,key)=>mask?.[STATE_KEYS.indexOf(key)]==='1';
export function markSlot(mask,key){const i=STATE_KEYS.indexOf(key);if(i<0||!maskOk(mask))throw Error('숙박 상태 확인');return mask.slice(0,i)+'1'+mask.slice(i+1);}
const dateMs=d=>{const n=Date.parse(d+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==d)throw Error('숙박 날짜 확인');return n;};
const clock=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export function staySlots(r){
 const a=dateMs(r.checkin),b=dateMs(r.checkout),n=(b-a)/DAY;
 if(n<0)throw Error('숙박 날짜 순서');const p=r.stayPlan;
 const out=[{slot:'checkin',stateKey:'checkin',date:r.checkin,time:r.checkinTime,label:'체크인'}];
 if(p){
  if(n>MAX_LINKED_STAY_NIGHTS)throw Error('중간 일정 연결 최대 14박 · 기존 장기 자료 유지');
  if(!clock(p.morning)||!clock(p.evening)||p.morning>=p.evening)throw Error('숙소 출발·복귀 시각 확인');
  for(let i=1;i<n;i++){const date=new Date(a+i*DAY).toISOString().slice(0,10);
   out.push({slot:date+':morning',stateKey:'d'+i+'m',date,time:p.morning,label:'숙소 출발'},{slot:date+':evening',stateKey:'d'+i+'e',date,time:p.evening,label:'숙소 복귀'});}
 }
 out.push({slot:'checkout',stateKey:'checkout',date:r.checkout,time:r.checkoutTime,label:'체크아웃'});
 return out.map(s=>({...s,timeFixed:slotMarked(p?.locked,s.stateKey),done:slotMarked(p?.completed,s.stateKey)}));
}
export function validateStayPlan(r,old,zone){
 const p=r.stayPlan;if(!p){if(old?.stayPlan)throw Error('기존 숙박 일정 연결 제거 불가');return;}
 if(Object.keys(p).sort().join(',')!=='completed,evening,locked,morning'||!maskOk(p.locked)||!maskOk(p.completed))throw Error('숙박 일정 상태 확인');
 const slots=staySlots(r),ids=new Set(slots.map(s=>s.stateKey));
 for(const list of [p.locked,p.completed])if(STATE_KEYS.some((s,i)=>list[i]==='1'&&!ids.has(s)))throw Error('숙박 고정·완료 일정 보호');
 for(const s of slots)if(s.time&&(!zone||instants(s.date,s.time,zone).length!==1))throw Error('숙박 현지 날짜·시간대 확인');
 const prior=old?.stayPlan;
 if(prior){
  for(const k of ['locked','completed'])if([...prior[k]].some((s,i)=>s==='1'&&p[k][i]!=='1'))throw Error('고정·완료 상태 제거 불가');
  // Conservative protection shared with rules: once a slot is frozen, dates
  // and common morning/evening times cannot be modified by a bulk stay edit.
  if(prior.locked.includes('1')||prior.completed.includes('1')){
   if(['checkin','checkout','checkinTime','checkoutTime','name'].some(k=>old[k]!==r[k])||prior.morning!==p.morning||prior.evening!==p.evening)throw Error('고정·완료 숙박의 날짜·시간·숙소명 변경 불가');
  }
 }
}
