// Lodging schedule generation uses existing schedule schema, no booking collection.
export const MAX_LODGING_NIGHTS=14;
const clock=v=>{if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(v??''))throw Error('숙소 일정 시간을 확인하세요.');return v;};
export function lodgingPlan(input,{nights,checkout='11:00',morning='09:00',evening='20:00',maxDay=366}={}){
 const day=Number(input.day),n=Number(nights),name=String(input.place??'').trim();
 if(input.category!=='숙박'||!name)throw Error('숙소명을 입력하세요.');
 if(!Number.isInteger(day)||day<1||!Number.isInteger(n)||n<1||n>MAX_LODGING_NIGHTS||day+n>Math.min(366,maxDay))throw Error('숙박 일수와 여행 종료일을 확인하세요.');
 const checkin=clock(input.time);clock(checkout);clock(morning);clock(evening);
 if(morning>=evening)throw Error('숙소 출발 시간은 복귀 시간보다 빨라야 합니다.');
 const base={...input,category:'숙박',done:false};
 const nameFor=label=>{const v=name+' · '+label;if(v.length>160)throw Error('숙소명 길이를 줄이세요.');return v;};
 const common={...base,budget:0,budgetCategory:'숙박비',memo:'',expenseMemo:'',alternatives:[],manualKm:null,manualMins:null,guideStage:''};
 if(Object.hasOwn(common,'timeFixed')){common.timeFixed=false;common.durationMinutes=null;common.bufferMinutes=null;}
 const row=(day,time,label,guideStage='')=>({...common,day,time,place:nameFor(label),guideStage});
 const rows=[{...base,day,time:checkin,place:nameFor('체크인'),guideStage:'checkin'}];
 for(let i=1;i<n;i++)rows.push(row(day+i,morning,'숙소 출발'),row(day+i,evening,'숙소 복귀'));
 rows.push(row(day+n,checkout,'체크아웃','checkout'));
 return rows;
}
