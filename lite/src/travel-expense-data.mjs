// Pure validation only: shared by the online store and offline outbox. No DB, auth, or storage imports.
import {expenseVersion} from './route-plan.mjs';
import {fxMatchesAmount} from './expense-fx.mjs';
export const id=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(x))throw Error('잘못된 자료 ID');return x;};
export const text=(v,max)=>{const s=String(v??'').trim();if(s.length>max)throw Error('입력 길이 초과');return s;};
export const cash=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>1e12)throw Error('금액 확인');return n;};
export const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw Error('날짜 확인');return v;};
export function expenseData(input,authorMemberId){
 const d={stage:text(input.stage,40),cat:text(input.cat,80),place:text(input.place,160),amount:cash(input.amount),scheduleId:input.scheduleId?id(input.scheduleId):'',memo:text(input.memo,2000),authorMemberId:id(authorMemberId)};
 if(Object.hasOwn(input,'spentDate'))d.spentDate=input.spentDate===''?'':date(input.spentDate);
 if(Object.hasOwn(input,'spentTime')){const v=String(input.spentTime??'');if(v&&!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v))throw Error('지출 시간 확인');d.spentTime=v;}
 for(const [k,max] of [['address',300],['phone',60],['payer',80]])if(Object.hasOwn(input,k))d[k]=text(input[k],max);
 if(Object.hasOwn(input,'lat')||Object.hasOwn(input,'lng')){const coord=v=>v==null||v===''?null:Number(v);d.lat=coord(input.lat);d.lng=coord(input.lng);if((d.lat===null)!==(d.lng===null)||d.lat!==null&&(!Number.isFinite(d.lat)||!Number.isFinite(d.lng)||Math.abs(d.lat)>90||Math.abs(d.lng)>180))throw Error('지출 장소 좌표 확인');}
 if(!d.place)throw Error('지출 장소 확인');
 if(Object.hasOwn(input,'fx'))d.fx=fxMatchesAmount(input.fx,d.amount);
 return {...d,...expenseVersion(input)};
}
