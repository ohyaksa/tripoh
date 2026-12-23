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
