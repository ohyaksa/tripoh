import {readPreferences} from './preferences.mjs';
import {daysBetween,displayStatus} from './travel-home.mjs';
export function applyDisplayPreferences(prefs=readPreferences(),root=document.documentElement){
 root.dataset.tripohFont=prefs.font;root.dataset.tripohDensity=prefs.density;root.dataset.tripohTheme=['light','dark','system'].includes(prefs.theme)?prefs.theme:'light';
}
export function scheduleCostLabel(s,expenses,mode){
 if(mode==='hide')return '';const actual=expenses.filter(e=>e.archived!==true&&e.scheduleId===s.id);
 const won=n=>Number(n).toLocaleString('ko-KR')+'원';
 const actualText=actual.length?'실제 '+won(actual.reduce((n,e)=>n+Number(e.amount||0),0)):'실제 지출 미기록';
 return mode==='actual'?actualText:'예산 '+won(s.budget||0)+' · '+actualText;
}
export function sortVisibleTrips(rows,prefs,today){
 if(prefs.tripSort!=='upcoming')return rows.slice().sort((a,b)=>String(b.start??'').localeCompare(String(a.start??''))||String(a.id).localeCompare(String(b.id)));
 const rank=t=>{const s=displayStatus(t,typeof today==='function'?today(t):today);return s==='여행중'?0:s==='계획중'?1:s==='완료 대기중'?2:3;};
 return rows.slice().sort((a,b)=>rank(a)-rank(b)||(rank(a)<=1?String(a.start).localeCompare(String(b.start)):String(b.start).localeCompare(String(a.start)))||String(a.id).localeCompare(String(b.id)));
}
export function countdownLabel(trip,today){
 if(trip.status==='여행완료')return '';const d=daysBetween(today,trip.start);
 return Number.isFinite(d)&&d>0?'출발 D-'+d:'';
}
