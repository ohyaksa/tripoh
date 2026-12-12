import {daysBetween} from './travel-home.mjs';
import {tripClock,minute} from './preference-timeline.mjs';
import {externalRoutes,mapProvider} from './map-provider.mjs';
export function startupTrip(rows,prefs,now=new Date()){
 if(prefs.startScreen==='list')return null;
 const valid=rows.filter(t=>!t.archived&&t.status!=='여행완료'&&t.start&&t.end);
 const today=t=>tripClock(t,prefs,now).date;
 const ongoing=valid.filter(t=>t.start<=today(t)&&t.end>=today(t)).sort((a,b)=>b.start.localeCompare(a.start)||String(a.id).localeCompare(String(b.id)));
 if(ongoing.length)return ongoing[0];
 if(prefs.startScreen==='today')return null;
 // Recent means most recently started accessible trip, not a remembered personal identifier.
 return valid.filter(t=>t.start<=today(t)).sort((a,b)=>b.start.localeCompare(a.start)||String(a.id).localeCompare(String(b.id)))[0]??null;
}
export function preferredRoute(a,b,scope,prefs,platform='desktop'){
 const options=externalRoutes(a,b,scope,platform),auto=mapProvider(scope)==='kakao'?'kakao':'google';
 const requested=prefs.navigation==='auto'?auto:prefs.navigation;
 // Keep domestic-only providers out of overseas journeys; no broken custom links.
 const list=requested==='google'&&mapProvider(scope)==='kakao'?externalRoutes(a,b,'overseas',platform):options;
 const found=list.find(x=>x.id===requested&&x.url);
 return {route:found??options.find(x=>x.id===auto&&x.url)??options.find(x=>x.url),fallback:!found&&requested!==auto};
}
export function upcomingNotice(trip,s,clock,prefs){
 if(!s||prefs.alert==='off'||trip.status==='여행완료'||clock.date<trip.start||clock.date>trip.end)return '';
 const m=minute(s);if(m===null)return '';
 const day=daysBetween(trip.start,clock.date)+1;if(s.day!==day)return '';
 const delta=m-clock.minute;if(delta<0||delta>Number(prefs.alert))return '';
 return delta===0?'예정 시각입니다 · '+s.place:delta+'분 후 · '+s.place;
}
export function preparationNotice(trip,clock,prefs){
 const n=daysBetween(clock.date,trip.start);
 return prefs.offlineReminder==='before'&&trip.status!=='여행완료'&&n>=0&&n<=7?'출발 전 오프라인 여행 자료를 확인하세요. 이미 준비했다면 최신 자료인지 확인하세요.':'';
}
// Foreground only, release on leaving the trip; never imply a background wake lock.
export function mountTravelWakeLock(root,{enabled,active,request=()=>navigator.wakeLock.request('screen')}){
 const box=document.createElement('div');root.append(box);box.className='wake-lock-state';
 if(!enabled){box.hidden=true;return ()=>{};}
 let lock=null,pending=false,closed=false;
 const text=t=>{if(box.isConnected)box.textContent=t;};
 const release=()=>{const old=lock;lock=null;if(old)Promise.resolve(old.release()).catch(()=>{});};
 const update=async()=>{if(closed||!active()||document.visibilityState!=='visible'){release();return;}if(lock||pending)return;
 if(!navigator.wakeLock){text('이 브라우저는 화면 꺼짐 방지를 지원하지 않습니다.');return;}
 pending=true;try{const next=await request();if(closed||!active()||document.visibilityState!=='visible'){await next.release();return;}lock=next;text('여행 화면 꺼짐 방지 작동 중');next.addEventListener('release',()=>{if(lock===next){lock=null;text('화면 꺼짐 방지 해제 · 기기 상태 확인');}});}catch{text('화면 꺼짐 방지 불가 · 기기 설정을 확인하세요.');}finally{pending=false;}};
 const close=()=>{closed=true;release();document.removeEventListener('visibilitychange',update);};
 document.addEventListener('visibilitychange',update);void update();return close;
}
