import {newWaypoint} from './segment-waypoints.mjs';
import {locationLink,googleDayLinks} from './map-provider.mjs';
const add=(p,t,v)=>{const e=document.createElement(t);if(v!=null)e.textContent=v;p.append(e);return e;};
const button=(p,t,fn)=>{const b=add(p,'button',t);b.type='button';b.onclick=fn;return b;};
const option=(p,value,label)=>{add(p,'option',label).value=value;};
function field(p,label,type,value){const l=add(p,'label',label),e=add(l,type==='select'?'select':type==='textarea'?'textarea':'input');if(!['select','textarea'].includes(type))e.type=type;e.setAttribute('aria-label',label);e.value=value??'';return e;}
export function mountWaypointEditor(target,{visit,rows,originalIds,schedules,scope,isolated=false}){
 const panel=add(target,'details');panel.className='segment-waypoint-editor';const summary=add(panel,'summary'),body=add(panel,'div');let activeId=null;
 const draw=()=>{
  body.replaceChildren();const own=rows.filter(w=>w.segmentId===visit.id);summary.textContent='경유지 '+own.filter(w=>!w.archived).length+'곳';
  for(const [i,w] of own.entries()){
   const article=add(body,'details');article.className='waypoint-entry';const heading=add(article,'summary',(i+1)+'. '+(w.name||'새 경유지')+(w.archived?' · 보관':''));article.open=activeId===w.id;heading.onclick=()=>{if(article.open){activeId=null;return;}activeId=w.id;for(const other of body.querySelectorAll(':scope > details'))if(other!==article)other.open=false;};
   if(w.archived){button(article,'경유지 복구',()=>{if(!visit.archived){w.archived=false;draw();}}).disabled=visit.archived;continue;}
   const name=field(article,'경유지 이름','text',w.name);name.maxLength=160;
   const kind=field(article,'경유 유형','select');option(kind,'pass','단순 통과');option(kind,'visit','방문');kind.value=w.kind;kind.onchange=()=>w.kind=kind.value;
   const address=field(article,'경유지 주소','text',w.address);address.maxLength=300;
   const lat=field(article,'위도','number',w.lat),lng=field(article,'경도','number',w.lng);lat.step=lng.step='any';
   const date=field(article,'경유 날짜','date',w.date),time=field(article,'경유 시각','time',w.time);const mins=isolated?null:field(article,'경유 체류(분)','number',w.durationMinutes);if(mins){mins.min='0';mins.max='1440';}
   const map=add(article,'a','지도에서 장소 검색');map.target='_blank';map.rel='noopener noreferrer';
   const refreshMap=()=>map.href=locationLink({place:w.name,address:w.address,lat:w.lat,lng:w.lng},scope.value);
   name.oninput=()=>{w.name=name.value.trim();heading.textContent=(i+1)+'. '+(w.name||'새 경유지');refreshMap();};address.oninput=()=>{w.address=address.value.trim();refreshMap();};lat.oninput=()=>{w.lat=lat.value===''?null:Number(lat.value);refreshMap();};lng.oninput=()=>{w.lng=lng.value===''?null:Number(lng.value);refreshMap();};refreshMap();
   date.oninput=()=>w.date=date.value||null;time.oninput=()=>w.time=time.value||null;if(mins)mins.oninput=()=>w.durationMinutes=mins.value===''?null:Number(mins.value);
   const link=field(article,'연결 세부 일정','select');option(link,'','연결 안 함');
   for(const s of schedules.filter(s=>s.id===w.scheduleId||!s.archived&&(!s.visitId||s.visitId===visit.id)))option(link,s.id,s.day+'일차 · '+s.place+(s.archived?' · 보관':''));
   link.value=w.scheduleId??'';link.onchange=()=>w.scheduleId=link.value||null;
   const memo=field(article,'경유지 개인 메모 (마스터 전용)','textarea',w.memo);memo.maxLength=2000;memo.oninput=()=>w.memo=memo.value;
   for(const [delta,label] of [[-1,'경유지 위로'],[1,'경유지 아래로']])button(article,label,()=>{const a=rows.indexOf(w),b=rows.indexOf(own[i+delta]);[rows[a],rows[b]]=[rows[b],rows[a]];draw();}).disabled=!own[i+delta];
   if(!isolated||!originalIds.has(w.id))button(article,originalIds.has(w.id)?'경유지 보관':'경유지 삭제',()=>{if(originalIds.has(w.id))w.archived=true;else rows.splice(rows.indexOf(w),1);draw();});
  }
  if(!visit.archived)button(body,'경유지 추가',()=>{const next=newWaypoint(crypto.randomUUID(),visit.id);if(isolated)delete next.durationMinutes;rows.push(next);activeId=next.id;draw();});
 };
 draw();return panel;
}
export function mountWaypointSummary(target,waypoints,plan,scope){
 const active=waypoints.filter(w=>!w.archived);if(!active.length)return;
 const panel=add(target,'details');panel.className='segment-waypoint-summary';add(panel,'summary','경유지 '+active.length+'곳');
 for(const v of plan.visits.filter(v=>!v.archived))for(const [i,w] of active.filter(x=>x.segmentId===v.id).entries()){
  const row=add(panel,'p');add(row,'span',(v.order+1)+'구간 · '+(i+1)+'. '+w.name+' · '+(w.kind==='visit'?'방문':'통과')+(w.date?' · '+w.date:'')+(w.time?' '+w.time:'')+ (w.durationMinutes!=null?' · '+w.durationMinutes+'분':'')+(w.scheduleId?' · 일정 연결':'')+' ');
  const map=add(row,'a','지도');map.href=locationLink({place:w.name,address:w.address,lat:w.lat,lng:w.lng},scope);map.target='_blank';map.rel='noopener noreferrer';
 }
 if(scope==='overseas')for(const v of plan.visits.filter(v=>!v.archived)){
  const stops=active.filter(w=>w.segmentId===v.id).map(w=>({place:w.name,address:w.address,lat:w.lat,lng:w.lng}));
  if(stops.length>1)for(const part of googleDayLinks(stops)){const a=add(panel,'a',(v.order+1)+'구간 경유지 '+part.from+'~'+part.to+' 경로');a.href=part.url;a.target='_blank';a.rel='noopener noreferrer';}
 }

}
