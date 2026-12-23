// In-memory contract only; no persistence or migration.
export const TRANSPORT_TYPES=Object.freeze(['car','air','train','bus','ship','walk','camper','other']);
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
