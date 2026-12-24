import {instants} from './route-time.mjs';
// Service validation contract; persisted via segment-service-records.
export const TRANSPORT_TYPES=Object.freeze(['car','air','train','bus','ship','walk','camper','other']);
// Optional mode-specific fields. Existing free-text values are retained independently.
const f=(key,label,max=120)=>Object.freeze({key,label,max});
const choice=(key,label,options)=>Object.freeze({key,label,options:Object.freeze(options)});
const km=(key,label)=>Object.freeze({key,label,number:true});
export const TRANSPORT_DETAIL_FIELDS=Object.freeze({
 car:Object.freeze([choice('carUse','차량 이용 방식',[['','미정'],['own','자가용'],['rent','렌터카'],['taxi','택시'],['other','기타']]),f('carModel','차종·차량명'),f('carPickup','차량 인수 장소',200),f('carReturn','차량 반납 장소',200),f('carParking','주차 정보',200)]),
 air:Object.freeze([f('airFrom','출발 공항'),f('airTo','도착 공항'),f('airFromTerminal','출발 터미널'),f('airToTerminal','도착 터미널'),f('airGate','탑승구'),f('airCabin','좌석 등급'),f('airSeat','좌석 번호')]),
 train:Object.freeze([f('railFrom','출발역'),f('railTo','도착역'),f('railPlatform','승강장'),f('railCar','객차 번호'),f('railSeat','좌석 번호')]),
 bus:Object.freeze([f('busFrom','출발 정류장·터미널'),f('busTo','도착 정류장·터미널'),f('busPlatform','승차장'),f('busSeat','좌석 번호')]),
 ship:Object.freeze([f('shipFrom','출발 항구'),f('shipTo','도착 항구'),f('shipName','선박명'),f('shipCabin','객실·좌석')]),
 walk:Object.freeze([f('walkRoute','도보 경로',300),km('walkKm','도보 거리 (km)')]),
 camper:Object.freeze([choice('camperUse','캠핑카 이용 방식',[['','미정'],['own','자가용'],['rent','렌트'],['other','기타']]),f('camperModel','캠핑카 차종'),f('camperPickup','차량 인수 장소',200),f('camperReturn','차량 반납 장소',200),f('camperSite','캠핑장·주차 장소',200)]),
 other:Object.freeze([f('otherMode','교통수단 이름'),f('otherFrom','출발 장소'),f('otherTo','도착 장소'),f('otherRoute','이동 경로',300)])
});
const legacyDetailKeys=['vehicle','flight','rail','bus','ship','walking','camper','other'];
const detailSpecs=new Map([...legacyDetailKeys.map(key=>[key,f(key,key,300)]),...Object.values(TRANSPORT_DETAIL_FIELDS).flat().map(x=>[x.key,x])]);
export function normalizeTransportDetails(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('교통 상세 정보 확인');
 const result={};
 for(const [key,v] of Object.entries(value)){
  const spec=detailSpecs.get(key);if(!spec)throw Error('지원하지 않는 교통 상세 필드');
  if(spec.number){if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)||v<0||v>40075))throw Error(spec.label+' 확인');result[key]=v;}
  else if(spec.options){if(typeof v!=='string'||!spec.options.some(([k])=>k===v))throw Error(spec.label+' 확인');result[key]=v;}
  else result[key]=optionalText(v,spec.max);
 }
 return result;
}
export const STAY_TYPES=Object.freeze(['hotel','rental','transport','other']);
export const RESERVATION_TYPES=Object.freeze(['transport','stay','rental','attraction','restaurant','other']);
export const RESERVATION_STATES=Object.freeze(['unbooked','booked','canceled']);
export const PAYMENT_STATES=Object.freeze(['unpaid','partial','paid','refunded']);
const choose=(value,allowed,label)=>{if(!allowed.includes(value))throw Error(label+' 확인');return value;};
export const transportType=value=>choose(value,TRANSPORT_TYPES,'교통수단');
export const stayType=value=>choose(value,STAY_TYPES,'숙박 유형');
export function reservationStatus(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['type','state','payment'].includes(k)))throw Error('예약 정보 확인');
 return {type:choose(value.type,RESERVATION_TYPES,'예약 유형'),state:choose(value.state,RESERVATION_STATES,'예약 상태'),payment:choose(value.payment,PAYMENT_STATES,'결제 상태')};
}

// Validate independent service identities and segment ownership without mutating inputs.
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
export function segmentServiceIndex(segmentIds,records){
 if(!Array.isArray(segmentIds)||segmentIds.some(v=>!id(v))||new Set(segmentIds).size!==segmentIds.length||!Array.isArray(records))throw Error('구간 목록 확인');
 const index=new Map(segmentIds.map(v=>[v,[]])),seen=new Set();
 for(const r of records){
  if(!r||typeof r!=='object'||Array.isArray(r)||!id(r.id)||!index.has(r.segmentId)||seen.has(r.id))throw Error('서비스 ID 또는 구간 연결 확인');
  let type;
  if(r.kind==='transport')type=transportType(r.type);
  else if(r.kind==='stay')type=stayType(r.type);
  else if(r.kind==='reservation')type=reservationStatus({type:r.type,state:r.state,payment:r.payment}).type;
  else throw Error('서비스 종류 확인');
  seen.add(r.id);index.get(r.segmentId).push({id:r.id,segmentId:r.segmentId,kind:r.kind,type,...(r.kind==='reservation'?{state:r.state,payment:r.payment}:{})});
 }
 return index;
}

const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('날짜 확인');return v;};
const clock=v=>{if(typeof v!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))throw Error('시간 확인');return v;};
export function stayPeriod(checkin,checkout){
 const a=date(checkin),b=date(checkout);
 const nights=(Date.parse(b)-Date.parse(a))/86400000;
 if(nights<0)throw Error('체크아웃 날짜 확인');
 return {checkin:a,checkout:b,nights};
}
export function localEndpoint(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!id(value.destinationId))throw Error('이동 여행지 확인');
 return {destinationId:value.destinationId,date:date(value.date),time:clock(value.time)};
}
export function reservationAmount(amount,currency,allowedCurrencies){
 if(!Array.isArray(allowedCurrencies))throw Error('지원 통화 확인');
 if(amount==null){if(currency!=null&&currency!==''&&!allowedCurrencies.includes(currency))throw Error('예약 통화 확인');return {amount:null,currency:currency||null};}
 if(typeof amount!=='number'||!Number.isFinite(amount)||amount<0||!allowedCurrencies.includes(currency))throw Error('예약 금액 또는 통화 확인');
 return {amount,currency};
}

export function transportElapsed(departure,arrival,destinations){
 const a=localEndpoint(departure),b=localEndpoint(arrival);
 const zone=e=>destinations.find(d=>d.id===e.destinationId&&!d.archived)?.zone;
 const za=zone(a),zb=zone(b);
 if(!za||!zb)throw Error('출발·도착 시간대 확인');
 const x=instants(a.date,a.time,za),y=instants(b.date,b.time,zb);
 if(x.length!==1||y.length!==1)throw Error('현지 시각 중복 또는 존재하지 않는 시각 확인');
 if(y[0]<x[0])throw Error('도착 시각이 출발보다 빠릅니다.');
 return {departureInstant:x[0],arrivalInstant:y[0],minutes:(y[0]-x[0])/60000};
}

 // Optional text fields are preserved, never silently truncated.
const optionalText=(v,max=2000)=>{if(v==null)return '';if(typeof v!=='string'||v.length>max)throw Error('상세 정보 확인');return v;};
const positiveInt=v=>{if(!Number.isSafeInteger(v)||v<1)throw Error('인원 또는 객실 수 확인');return v;};
export function stayDetails(value,allowedCurrencies){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('숙박 정보 확인');
 const {type,name,checkin,checkout,people,rooms,amount,currency}=value;
 const period=stayPeriod(checkin,checkout),money=reservationAmount(amount,currency,allowedCurrencies);
 return {type:stayType(type),name:optionalText(name,200),...period,people:positiveInt(people),rooms:positiveInt(rooms),...money,nightlyAverage:period.nights&&money.amount!==null?money.amount/period.nights:null,address:optionalText(value.address),phone:optionalText(value.phone,100),room:optionalText(value.room,200),breakfast:optionalFlag(value.breakfast),parking:optionalFlag(value.parking),reservationId:optionalId(value.reservationId),mapUrl:optionalUrl(value.mapUrl),memo:optionalText(value.memo)};
}
export function bookingDetails(value,allowedCurrencies){
 const status=reservationStatus({type:value?.type,state:value?.state,payment:value?.payment});
 const money=reservationAmount(value.amount,value.currency,allowedCurrencies);
 return {...status,...money,vendor:optionalText(value.vendor,200),reference:optionalText(value.reference,200),cancelDate:value.cancelDate?date(value.cancelDate):null,cancelTime:value.cancelTime?clock(value.cancelTime):null,url:optionalUrl(value.url),memo:optionalText(value.memo)};
}

const optionalFlag=v=>{if(v==null)return null;if(typeof v!=='boolean')throw Error('편의시설 확인');return v;};
const optionalId=v=>{if(v==null||v==='')return null;if(!id(v))throw Error('연결 ID 확인');return v;};
const optionalUrl=v=>{if(v==null||v==='')return '';const raw=optionalText(v,2000);const u=new URL(raw);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('웹 주소 확인');return raw;};
export function transportDetails(value,destinations){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('교통 정보 확인');
 return {type:transportType(value.type),departure:localEndpoint(value.departure),arrival:localEndpoint(value.arrival),...transportElapsed(value.departure,value.arrival,destinations),operator:optionalText(value.operator,200),serviceNumber:optionalText(value.serviceNumber,100),reservationId:optionalId(value.reservationId),memo:optionalText(value.memo)};
}

export function validateServiceLinks(segmentIds,records){
 const index=segmentServiceIndex(segmentIds,records);
 const bookings=new Map(records.filter(r=>r.kind==='reservation').map(r=>[r.id,r]));
 for(const r of records){
  if(r.kind==='reservation')continue;
  const ref=optionalId(r.reservationId);
  if(!ref)continue;
  const b=bookings.get(ref);
  if(!b||b.segmentId!==r.segmentId||(b.type!==r.kind&&!(b.type==='rental'&&((r.kind==='stay'&&r.type==='rental')||(r.kind==='transport'&&['car','camper'].includes(r.type))))))throw Error('예약 연결 확인');
 }
 return index;
}
export function cancellationInstant(value,zone){
 if(!value?.cancelDate){if(value?.cancelTime)throw Error('취소 기한 날짜 확인');return null;}
 const d=date(value.cancelDate);
 if(!value.cancelTime)return null;
 if(!zone)throw Error('취소 기한 시간대 확인');
 const times=instants(d,clock(value.cancelTime),zone);
 if(times.length!==1)throw Error('취소 기한 현지 시각 확인');
 return times[0];
}

