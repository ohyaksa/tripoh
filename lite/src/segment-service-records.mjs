// Private master-managed segment records. Existing visit IDs remain authoritative.
import {stayDetails,transportDetails,transportType,bookingDetails,validateServiceLinks,cancellationInstant} from './segment-services.mjs';
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const ordered=v=>Array.isArray(v)?v.map(ordered):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const equal=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
const fields=(v,keys)=>{if(!plain(v)||Object.keys(v).some(k=>!keys.includes(k)))throw Error('지원하지 않는 서비스 필드');};
const text=(v,max)=>{if(v==null)return '';if(typeof v!=='string'||v.length>max)throw Error('상세 정보 확인');return v;};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('날짜 확인');return v;};
const time=v=>{if(v==null||v==='')return null;if(typeof v!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))throw Error('시간 확인');return v;};
const typeFields=['vehicle','flight','rail','bus','ship','walking','camper','other'];
const base=['id','segmentId','kind','type','archived'];
const keys={
 transport:[...base,'departure','arrival','operator','serviceNumber','reservationId','memo','details'],
 stay:[...base,'name','checkin','checkout','checkinTime','checkoutTime','people','rooms','amount','currency','address','phone','room','breakfast','parking','reservationId','mapUrl','memo','includedInTransport'],
 reservation:[...base,'state','payment','amount','currency','vendor','reference','cancelDate','cancelTime','cancelZone','url','memo']
};
export const MAX_SEGMENT_SERVICES=300;
export function normalizeServices(records,plan,trip,currencies){
 if(!Array.isArray(records)||records.length>MAX_SEGMENT_SERVICES)throw Error('구간 서비스 수 확인');
 const visits=new Map(plan.visits.map(x=>[x.id,x])),ds=new Map(plan.destinations.map(x=>[x.id,x])),seen=new Set();
 const range=d=>{date(d);if(d<trip.start||d>trip.end)throw Error('전체 여행 기간 밖의 서비스');return d;};
 const moneyInput=r=>{
  if(r.amount==null){if(r.currency&& !currencies.includes(r.currency))throw Error('통화 확인');return {...r,amount:0,currency:r.currency||currencies[0]};}
  return r;
 };
 const moneyResult=(r,d)=>r.amount==null?{...d,amount:null,currency:r.currency||null}:d;
 const result=records.map(r=>{
  if(!plain(r)||!keys[r.kind]||!id(r.id)||seen.has(r.id)||!visits.has(r.segmentId)||typeof r.archived!=='boolean')throw Error('서비스 ID 또는 구간 확인');
  fields(r,keys[r.kind]);seen.add(r.id);
  if(!r.archived&&visits.get(r.segmentId).archived)throw Error('서비스를 먼저 보관하세요.');
  const identity={id:r.id,segmentId:r.segmentId,kind:r.kind,archived:r.archived};
  if(r.kind==='transport'){
   const endpoint=e=>{
    fields(e,['destinationId','date','time']);
    const destinationId=e.destinationId||null;
    if(destinationId&&(!ds.has(destinationId)||(!r.archived&&ds.get(destinationId).archived)))throw Error('출도착 여행지 확인');
    return {destinationId,date:e.date?range(e.date):null,time:time(e.time)};
   };
   const departure=endpoint(r.departure),arrival=endpoint(r.arrival);
   const reservationId=r.reservationId||null;if(reservationId&&!id(reservationId))throw Error('연결 ID 확인');
   const d={type:transportType(r.type),departure,arrival,operator:text(r.operator,200),serviceNumber:text(r.serviceNumber,100),reservationId,memo:text(r.memo,2000)};
   if([departure,arrival].every(e=>e.destinationId&&e.date&&e.time&&ds.get(e.destinationId)?.zone))transportDetails(d,plan.destinations.map(x=>r.archived?{...x,archived:false}:x));
   fields(r.details??{},typeFields);const details=Object.fromEntries(typeFields.filter(k=>Object.hasOwn(r.details??{},k)).map(k=>[k,text(r.details[k],300)]));
   return {...identity,...d,details};
  }
  if(r.kind==='stay'){
   const {nights,nightlyAverage,...d}=stayDetails(moneyInput(r),currencies);range(d.checkin);range(d.checkout);
   if(r.includedInTransport!=null&&typeof r.includedInTransport!=='boolean')throw Error('운송요금 포함 여부 확인');
   return {...identity,...moneyResult(r,d),checkinTime:time(r.checkinTime),checkoutTime:time(r.checkoutTime),includedInTransport:r.includedInTransport===true};
  }
  const d=bookingDetails(moneyInput(r),currencies),cancelZone=text(r.cancelZone,80);
  cancellationInstant(d,cancelZone||null);
  return {...identity,...moneyResult(r,d),cancelZone};
 });
 validateServiceLinks([...visits.keys()],result);
 const indexed=new Map(result.map(r=>[r.id,r]));
 for(const r of result)if(!r.archived&&r.reservationId&&indexed.get(r.reservationId)?.archived)throw Error('활성 서비스의 예약을 먼저 해제하세요.');
 return result;
}
export function serviceDelta(before,after){
 const old=new Map(before.map(r=>[r.id,r])),edits=[];
 for(const r of after){
  const prior=old.get(r.id);
  if(prior&&(prior.segmentId!==r.segmentId||prior.kind!==r.kind))throw Error('서비스 ID의 구간·종류 변경 불가');
  if(!prior||!equal(prior,r))edits.push(r);
  old.delete(r.id);
 }
 if(old.size)throw Error('서비스는 삭제하지 않고 보관합니다.');
 return edits;
}
export function serviceDocument({id,...data}){
 const {segmentId,kind,archived,...body}=data;
 const payload=JSON.stringify(body);
 if(new TextEncoder().encode(payload).length>24000)throw Error('서비스 기록 용량 확인');
 return {segmentId,kind,archived,payload};
}
export function readServiceDocuments(ids,docs,plan,trip,currencies){
 if(!Array.isArray(ids)||ids.length>MAX_SEGMENT_SERVICES||new Set(ids).size!==ids.length||ids.some(x=>!id(x))||docs.length!==ids.length)throw Error('서비스 목록 누락 또는 중복');
 const by=new Map(docs.map(d=>[d.id,d]));
 const raw=ids.map(key=>{const d=by.get(key);fields(d,['id','segmentId','kind','archived','payload']);if(typeof d.payload!=='string'||new TextEncoder().encode(d.payload).length>24000)throw Error('서비스 원본 확인');
  const body=JSON.parse(d.payload);if(!plain(body)||['id','segmentId','kind','archived'].some(k=>Object.hasOwn(body,k)))throw Error('서비스 원본 ID 확인');
  return {id:key,segmentId:d.segmentId,kind:d.kind,archived:d.archived,...body};
 });
 const result=normalizeServices(raw,plan,trip,currencies);
 if(result.some((r,i)=>!equal(r,raw[i])))throw Error('서비스 원본 필드 누락');
 return result;
}
