// New lodging only. Ordinary editing/copy never expands an existing booking.
import {lodgingPlan,MAX_LODGING_NIGHTS} from './lodging-plan.mjs';
const add=(p,t,label)=>{const e=document.createElement(t);if(label!==undefined)e.textContent=label;p.append(e);return e;};
export function mountLodgingPlan(form,{category,place,day,time,maxDay,enabled=true}){
 if(!enabled)return {refresh(){},options(){return null;}};
 const box=add(form,'div');box.className='lodging-plan';box.hidden=true;
 const label=add(box,'label'),auto=add(label,'input');auto.type='checkbox';auto.checked=true;label.append(document.createTextNode(' 숙박 일정 자동 등록'));
 const body=add(box,'div');body.className='lodging-plan-fields';
 function input(label,type,value){const l=add(body,'label',label),e=add(l,'input');e.type=type;e.value=value;e.setAttribute('aria-label',label);return e;}
 const nights=input('숙박 일수 (박)','number','1');nights.min='1';nights.max=String(MAX_LODGING_NIGHTS);nights.step='1';nights.inputMode='numeric';
 const checkout=input('체크아웃 시간','time','11:00');
 const extra=add(body,'details');add(extra,'summary','연박 중 숙소 출발·복귀 시간');
 function extraTime(label,value){const l=add(extra,'label',label),e=add(l,'input');e.type='time';e.value=value;e.setAttribute('aria-label',label);return e;}
 const morning=extraTime('연박 숙소 출발 시간','09:00'),evening=extraTime('연박 숙소 복귀 시간','20:00');
 const preview=add(body,'div');preview.className='lodging-preview';preview.setAttribute('role','status');
 let priorTime=time.value,was=false,userTime=false;
 const options=()=>!box.hidden&&auto.checked?{nights:nights.value,checkout:checkout.value,morning:morning.value,evening:evening.value,maxDay}:null;
 function refresh(){
  const show=category.value==='숙박',on=show&&auto.checked;
  if(on&&!was){priorTime=time.value;if(!userTime)time.value='15:00';}
  if(!on&&was&&!userTime)time.value=priorTime;
  was=on;box.hidden=!show;body.hidden=!on;
  for(const e of [nights,checkout,morning,evening])e.disabled=!on;
  if(!on)return;
  const limit=Math.min(MAX_LODGING_NIGHTS,maxDay-Number(day.value));nights.max=String(Math.max(0,limit));extra.hidden=Number(nights.value)<2;preview.replaceChildren();
  try{const rows=lodgingPlan({category:'숙박',place:place.value,day:day.value,time:time.value},options());add(preview,'strong',rows.length+'개 일정 자동 등록');for(const r of rows)add(preview,'small',r.day+'일차 '+r.time+' · '+r.place);add(preview,'small','숙박비는 체크인에 한 번만 기록합니다. 저장 후 각 일정을 수정할 수 있습니다.');}catch(e){add(preview,'small',e.message);}
 }
 time.addEventListener('input',()=>{userTime=true;refresh();});
 for(const e of [day,place,nights,checkout,morning,evening])e.addEventListener('input',refresh);
 auto.addEventListener('change',refresh);
 return {box,refresh,options};
}
