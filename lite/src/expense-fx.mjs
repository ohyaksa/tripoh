// TO-DEC-FX-001 B: original foreign amount and immutable historical rate snapshots.
export const FX_CURRENCIES=Object.freeze(["JPY","USD","EUR","CNY","TWD","HKD","MOP","THB","VND","PHP","SGD","MYR","IDR","GBP","AUD","NZD","CAD","CHF","INR","AED","SAR","TRY","MXN","BRL","CZK","HUF","PLN","SEK","NOK","DKK","ZAR"]);
export const FX_METHODS=Object.freeze(['cash','toss','travelwallet','card','other']);
export const FX_HISTORY_LIMIT=8;
const MAX=1e12, RATE_MAX=1e12;
const keys=['currency','foreignMinor','method','rateMicros','source','rateDate','billedKrw'];
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const validInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const dateOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const fail=message=>{throw Error(message);};
export function currencyScale(code){if(!FX_CURRENCIES.includes(code))fail('지원 통화 확인');return ['JPY','VND'].includes(code)?1:100;}
export function displayRateUnit(code){currencyScale(code);return ['JPY','VND','IDR'].includes(code)?100:1;}
// Parse decimal strings without floating-point rounding or silently truncating input.
function decimalInt(value,places,max,label){
 const s=String(value??'').trim(),m=/^(\d+)(?:\.(\d+))?$/.exec(s);
 if(!m||(m[2]??'').length>places||s.length>32)fail(label+' 확인');
 const n=BigInt(m[1])*10n**BigInt(places)+BigInt((m[2]??'').padEnd(places,'0')||'0');
 if(n>BigInt(max))fail(label+' 범위 확인');return Number(n);
}
export function parseForeignAmount(value,code){return decimalInt(value,currencyScale(code)===1?0:2,MAX,'외화 금액');}
export function parseDisplayRate(value,code){const unit=displayRateUnit(code),n=decimalInt(value,unit===100?4:6,RATE_MAX,'적용 환율');if(n<=0)fail('적용 환율은 0보다 커야 합니다.');return n;}
export function autoRateMicros(rate){if(typeof rate!=='number'||!Number.isFinite(rate)||rate<=0)fail('자동 환율 확인');const n=Math.round(rate*1e6);if(!validInt(n,1,RATE_MAX))fail('자동 환율 범위 확인');return n;}
export function normalizePayment(v){
 if(!object(v)||Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k)))fail('외화 결제 정보 형식 확인');
 if(!FX_CURRENCIES.includes(v.currency)||!FX_METHODS.includes(v.method)||!validInt(v.foreignMinor,1,MAX)||!validInt(v.rateMicros,1,RATE_MAX)||!['auto','manual'].includes(v.source)||!(v.rateDate===''&&v.source==='manual'||dateOk(v.rateDate))||!(v.billedKrw===null||validInt(v.billedKrw,0,MAX)))fail('외화 결제 정보 확인');
 const out=Object.fromEntries(keys.map(k=>[k,v[k]]));convertedKrw(out);return out;
}
export function convertedKrw(p){
 const den=BigInt(currencyScale(p.currency))*1000000n;
 const rounded=(BigInt(p.foreignMinor)*BigInt(p.rateMicros)+den/2n)/den;
 if(rounded<0n||rounded>BigInt(MAX))fail('환산 금액 범위 확인');
 return Number(rounded);
}
export function settlementKrw(p){return p.billedKrw===null?convertedKrw(p):p.billedKrw;}
export function normalizeExpenseFx(v){
 if(!object(v)||Object.keys(v).length!==2||!Object.hasOwn(v,'payment')||!Array.isArray(v.history)||v.history.length>FX_HISTORY_LIMIT)fail('외화 변경 이력 확인');
 return {payment:normalizePayment(v.payment),history:v.history.map(normalizePayment)};
}
export function reviseFx(old,payment){
 const next=normalizePayment(payment);if(!old)return {payment:next,history:[]};
 const prior=normalizeExpenseFx(old);
 if(JSON.stringify(prior.payment)===JSON.stringify(next))return prior;
 if(prior.history.length>=FX_HISTORY_LIMIT)fail('외화 수정 이력 한도 도달 · 기존 이력을 삭제하지 않습니다.');
 return {payment:next,history:[...prior.history,prior.payment]};
}
export function fxMatchesAmount(value,amount){const fx=normalizeExpenseFx(value);if(settlementKrw(fx.payment)!==amount)fail('외화 환산·확정 원화 금액과 저장 금액이 일치하지 않습니다.');return fx;}
export function formatAppliedRate(p){const unit=displayRateUnit(p.currency);return unit+' '+p.currency+' = '+(p.rateMicros*unit/1e6).toLocaleString('ko-KR',{maximumFractionDigits:6})+'원';}
export function foreignDisplay(p){return (p.foreignMinor/currencyScale(p.currency)).toLocaleString('ko-KR',{maximumFractionDigits:2})+' '+p.currency;}
export function billedEffectiveRate(p){return p.billedKrw===null?null:p.billedKrw/(p.foreignMinor/currencyScale(p.currency));}
// Defaults are personal/session-scoped and do not modify any already stored expense.
export function createRateDefaults(){
 const values=new Map();
 const key=(trip,currency,method)=>JSON.stringify([trip,currency,method]);
 return {get(trip,currency,method){const p=values.get(key(trip,currency,method));return p?{...p}:null;},
  applyAfterSave(trip,payment,scope){if(!['one','future'].includes(scope))fail('환율 적용 범위 확인');if(scope==='one')return;const p=normalizePayment(payment);values.set(key(trip,p.currency,p.method),{rateMicros:p.rateMicros,source:p.source,rateDate:p.rateDate});},
  clear(){values.clear();}};
}
