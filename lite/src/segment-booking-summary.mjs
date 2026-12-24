// BOOK-01~10: authenticated online members only. Never import this into the offline reader.
import {validId,label,currencies} from './route-plan.mjs';
import {reservationAmount,RESERVATION_TYPES,STAY_TYPES} from './segment-services.mjs';
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const canon=x=>Array.isArray(x)?x.map(canon):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const equal=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
const keys=['id','segmentId','kind','type','reference','amount','currency'];
export function bookingSummary(r){
 if(r.archived||!['reservation','stay'].includes(r.kind))return null;
 const reference=r.kind==='reservation'?r.reference:'';
 if(!reference&&r.amount==null)return null;
 // Stay cost and reservation input remain distinct sources. Never treat an amount as a payment receipt or sum them.
 return {id:r.id,segmentId:r.segmentId,kind:r.kind,type:r.type,reference,amount:r.amount??null,currency:r.amount==null?null:r.currency};
}
export const bookingSummaries=records=>records.map(bookingSummary).filter(Boolean);
export function readBookingSummaries(ids,docs,plan){
 if(!Array.isArray(ids)||ids.length>300||new Set(ids).size!==ids.length||ids.some(x=>!validId(x))||!Array.isArray(docs)||docs.length!==ids.length)throw Error('예약 공개 정보 누락 또는 중복');
 const by=new Map(docs.map(r=>[r.id,r])),visits=new Set(plan.visits.filter(v=>!v.archived).map(v=>v.id));
 return ids.map(id=>{
  const r=by.get(id);
  if(!plain(r)||Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k))||!visits.has(r.segmentId)||!['reservation','stay'].includes(r.kind)||!(r.kind==='reservation'?RESERVATION_TYPES:STAY_TYPES).includes(r.type)||typeof r.reference!=='string'||r.reference.length>200||r.kind==='stay'&&r.reference!==''||!r.reference&&r.amount===null||r.amount===null&&r.currency!==null)throw Error('예약 공개 정보 확인');
  const money=reservationAmount(r.amount,r.currency,currencies);
  if(!equal(money,{amount:r.amount,currency:r.currency}))throw Error('예약 공개 금액 확인');
  return r;
 });
}
export function assertBookingProjection(ids,docs,plan,records){
 const actual=readBookingSummaries(ids,docs,plan),expected=bookingSummaries(records),sort=xs=>[...xs].sort((a,b)=>a.id.localeCompare(b.id));
 if(!equal(sort(actual),sort(expected)))throw Error('예약 공개 정보와 원본 불일치');
 return actual;
}
const names={transport:'교통',stay:'숙박',rental:'렌터카·임대',attraction:'관광·입장권',restaurant:'식당',other:'기타',hotel:'호텔·리조트·모텔'};
export function bookingViews(rows,plan){
 const ds=new Map(plan.destinations.map(d=>[d.id,label(d)])),vs=new Map(plan.visits.map(v=>[v.id,v]));
 return rows.map(r=>({kind:r.kind,type:r.type,segment:ds.get(vs.get(r.segmentId)?.destinationId)||'여행지 미정',reference:r.reference,amount:r.amount,currency:r.currency}));
}
export function mountBookingSummaries(parent,rows){
 if(!rows?.length)return;
 const add=(p,t,v)=>{const e=document.createElement(t);if(v!=null)e.textContent=v;p.append(e);return e;};
 const panel=add(parent,'details');panel.className='booking-summary-list';add(panel,'summary','예약번호·입력 금액 ('+rows.length+')');
 add(panel,'small','예약·숙박에 입력한 금액입니다. 실제 가계부 합계와 별도이며 중복 합산하지 않습니다.');
 for(const r of rows){
  const a=add(panel,'article');add(a,'strong',(r.kind==='stay'?'숙박 입력':'예약')+' · '+(names[r.type]||r.type)+' · '+r.segment);
  if(r.reference)add(a,'p','예약번호 '+r.reference);
  if(r.amount!==null)add(a,'p','입력 금액 '+r.amount.toLocaleString('ko-KR',{maximumFractionDigits:20})+' '+r.currency);
 }
 return panel;
}
