import {wallTime} from './route-time.mjs';
import {compactAction} from './ui-icons.mjs';
import {mapProvider,locationLink,legLink,hasKakaoConfig,renderKakaoMap,validCoords,externalRoutes,navPlatform,mountCurrentLocation,googleDayLinks} from './map-provider.mjs';
export {locationLink,legLink} from './map-provider.mjs';
// V29: no paid APIs. Coordinate diagram is not a navigable road route.
export function pointsFor(schedules){
 return [...schedules].sort((a,b)=>a.day-b.day||String(a.time).localeCompare(String(b.time))).map((s,i)=>({...s,number:i+1})).filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&Math.abs(s.lat)<=90&&Math.abs(s.lng)<=180);
}
// Legacy V1.5 approximation: straight-line great-circle distance ×1.3, driving at 55 km/h. Not routing.
export function segmentEstimate(a,b){if(!a||!b)return null;let autoKm=null,autoMins=null;if(validCoords(a)&&validCoords(b)){const rad=x=>x*Math.PI/180,p=rad(b.lat-a.lat),q=rad(b.lng-a.lng);const h=Math.sin(p/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(q/2)**2;autoKm=6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))*1.3;autoMins=autoKm===0?0:Math.max(5,Math.round(autoKm/55*60));}const km=Number.isFinite(a.manualKm)&&a.manualKm>=0?a.manualKm:autoKm,mins=Number.isInteger(a.manualMins)&&a.manualMins>=0?a.manualMins:autoMins;return {km,mins,manualKm:km!==null&&km===a.manualKm,manualMins:mins!==null&&mins===a.manualMins};}
export function segmentLabel(a,b){const v=segmentEstimate(a,b);if(!v)return '';return '다음 일정까지 · '+(v.km===null?'거리 미확인':v.km.toFixed(1)+'km '+(v.manualKm?'(수동)':'(추정)'))+' / '+(v.mins===null?'시간 미확인':v.mins+'분 '+(v.manualMins?'(수동)':'(추정)'));}
const pad=n=>String(n).padStart(2,'0');
export function localDate(d=new Date()){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
export function tripDate(start,day){const d=new Date(start+'T00:00:00Z');if(!Number.isFinite(d.getTime())||!Number.isInteger(day)||day<1||day>366)throw Error('날짜 확인');d.setUTCDate(d.getUTCDate()+day-1);return d.toISOString().slice(0,10);}
export function forecastAllowed(date,today){const gap=(Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;return Number.isFinite(gap)&&gap>=0&&gap<=7;}
const cache=new Map(),pendingForecasts=new Map();
export async function forecast(s,date,today=localDate(),fetcher=fetch){
 if(!forecastAllowed(date,today)||!pointsFor([s]).length)throw Error('좌표가 있고 7일 이내인 일정만 예보를 조회할 수 있습니다.');
 const key=[s.lat,s.lng,date,s.routeZone].join('|'),prior=cache.get(key);if(prior&&Date.now()-prior.at<30*60*1000)return prior.data;
 if(pendingForecasts.has(key))return pendingForecasts.get(key);
 const task=(async()=>{
 const url='https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:String(s.lat),longitude:String(s.lng),daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',timezone:s.routeZone||'auto',start_date:date,end_date:date});
 const response=await fetcher(url,{signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer'});if(!response.ok)throw Error('날씨 조회 실패');
 const json=await response.json(),d=json.daily,i=d?.time?.indexOf(date)??-1;
 if(i<0||![d.temperature_2m_min?.[i],d.temperature_2m_max?.[i],d.weather_code?.[i]].every(Number.isFinite))throw Error('예보 자료 없음');
 const data={date,min:d.temperature_2m_min[i],max:d.temperature_2m_max[i],code:d.weather_code[i],rain:Number.isFinite(d.precipitation_probability_max?.[i])?d.precipitation_probability_max[i]:null};cache.set(key,{at:Date.now(),data});if(cache.size>128)cache.delete(cache.keys().next().value);return data;
 })();pendingForecasts.set(key,task);try{return await task;}finally{pendingForecasts.delete(key);}
}
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const add=(p,t,s)=>{const e=el(t,s);p.append(e);return e;};
const svg=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
let routeSerial=0;const pendingMaps=new WeakMap();let mapObserver=null;
function mountVisibleMap(root,points,onResult){const start=async()=>{if(root.isConnected){const ok=await renderKakaoMap(root,points);if(root.isConnected)onResult(ok);}};if(typeof IntersectionObserver!=='function'){start();return;}if(!mapObserver)mapObserver=new IntersectionObserver(entries=>{for(const e of entries){if(e.isIntersecting||!e.target.isConnected){mapObserver.unobserve(e.target);const task=pendingMaps.get(e.target);pendingMaps.delete(e.target);if(e.isIntersecting&&e.target.isConnected)task?.();}}},{rootMargin:'80px'});root.style.minHeight='44px';pendingMaps.set(root,start);mapObserver.observe(root);}
export function renderRoute(root,schedules,{start,weather=true,scope,inline=false,showList=true,defaultOpen=false,compactList=false}={}){
 const serial=++routeSerial;
 const rows=[...schedules].sort((a,b)=>a.day-b.day||String(a.time).localeCompare(String(b.time)));
 const panel=add(root,inline?'div':'details');if(!inline)add(panel,'summary','일정 지도·이동 경로'+(weather?'·날씨':''));
 const box=add(panel,'div');let rendered=false;const provider=mapProvider(scope);
 const render=()=>{if((!inline&&!panel.open)||rendered)return;rendered=true;
  if(!inline)mountCurrentLocation(box,scope);
  const days=[...new Set(rows.map(s=>s.day))];
  const international=rows.filter(s=>s.routeCountry);
  if(international.length){
   const transitions=international.filter((s,i)=>i&&s.routeCountry!==international[i-1].routeCountry);
   add(box,'small',international.map(s=>s.routePlace).filter((x,i,a)=>i===0||a[i-1]!==x).join(' → '));
   if(transitions.length)add(box,'small','국가 간 이동 '+transitions.length+'회 · 일차별 지도에서 경로 확인');
  }
  for(const day of days){const r=rows.filter(s=>s.day===day),p=pointsFor(r);add(box,'h4',day+'일차');if(provider==='google'){for(const route of googleDayLinks(r)){const a=add(box,'a',route.from===route.to?'Google Maps 장소 보기':'Google Maps '+route.from+'~'+route.to+'번 경로 보기');a.href=route.url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;padding:10px;margin:4px 0;border:1px solid #b9cbc4;border-radius:8px';}add(box,'small','무료 Google Maps 연결 · 실제 경로는 Google Maps에서 계산됩니다.');}if(p.length){
   const useKakao=provider==='kakao'&&hasKakaoConfig();const k=provider==='kakao'?add(box,'div'):null;
   if(k&&!useKakao)add(k,'small','카카오 지도 SDK 연결 전 · 외부 카카오맵 이용 가능');
   const fallback=add(box,'div');fallback.dataset.routeFallback='true';fallback.hidden=useKakao;
   const chart=svg('svg',{viewBox:'0 0 320 210',role:'img','aria-label':'좌표 기반 이동 순서 개략도'});chart.style.cssText='width:100%;max-height:260px;background:#eef4f0;border-radius:8px';fallback.append(chart);
   const west=Math.min(...p.map(x=>x.lng)),east=Math.max(...p.map(x=>x.lng)),south=Math.min(...p.map(x=>x.lat)),north=Math.max(...p.map(x=>x.lat));
   const cos=Math.max(.01,Math.cos((north+south)/2*Math.PI/180)),dx=(east-west)*cos,dy=north-south,scale=Math.min(260/Math.max(dx,.00001),150/Math.max(dy,.00001));
   const xy=x=>[160+(x.lng-(west+east)/2)*cos*scale,105- (x.lat-(south+north)/2)*scale];
   const defs=svg('defs',{}),marker=svg('marker',{id:'route-arrow-'+serial+'-'+day,markerWidth:7,markerHeight:7,refX:6,refY:3,orient:'auto',markerUnits:'strokeWidth'});marker.append(svg('path',{d:'M0 0 L6 3 L0 6 Z',fill:'#447d6a'}));defs.append(marker);chart.append(defs);
   for(let i=1;i<p.length;i++){if(p[i].number!==p[i-1].number+1)continue;const a=xy(p[i-1]),b=xy(p[i]);chart.append(svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:'#447d6a','stroke-width':p[i].done===true?4:2,'marker-end':'url(#route-arrow-'+serial+'-'+day+')'}));}
   for(const s of p){const [x,y]=xy(s);chart.append(svg('circle',{cx:x,cy:y,r:10,fill:'#235f50',stroke:'white'}));const t=svg('text',{x,y:y+4,'font-size':10,'text-anchor':'middle',fill:'white'});t.textContent=s.number;chart.append(t);}
   add(fallback,'small','좌표 기반 직선 개략도 · 실제 도로 경로는 외부 지도에서 확인');if(useKakao)mountVisibleMap(k,p,ok=>{fallback.hidden=ok;});
  }else add(box,'p','등록된 좌표 없음 · 장소명으로 외부 지도 검색 가능');
  const linkRoot=showList&&compactList?add(box,'details'):box;if(showList&&compactList){linkRoot.className='route-place-links';add(linkRoot,'summary','장소별 길찾기·날씨 · '+r.length+'건');}if(showList)for(const [i,s] of r.entries()){const a=add(linkRoot,'article');add(a,'strong',(i+1)+'. '+s.time+' '+s.place);mountScheduleRouteTools(a,s,{previous:i?r[i-1]:null,scope,start,weather});
  }
 }
 if(weather){const c=add(box,'small','날씨는 버튼을 눌렀을 때 좌표와 날짜만 Open-Meteo에 전송합니다. 예보는 변경될 수 있습니다.');const l=add(c,'a',' 출처');l.href='https://open-meteo.com/';l.target='_blank';l.rel='noopener noreferrer';}
 };if(inline)render();else{panel.ontoggle=render;if(defaultOpen){panel.open=true;render();}}return panel;
}

export function mountScheduleRouteTools(a,s,{previous=null,scope,start,weather=true}={}){
 const provider=mapProvider(scope),platform=navPlatform(navigator.userAgent,navigator.maxTouchPoints);const places=add(a,'div');for(const mode of provider?[scope]:['domestic','overseas']){const l=add(places,'a',mapProvider(mode)==='kakao'?'카카오맵 장소 보기':'Google Maps 장소 보기');l.href=locationLink(s,mode);l.target='_blank';l.rel='noopener noreferrer';l.style.marginRight='12px';}
   const nav=add(a,'details');add(nav,'summary',previous?'외부 길찾기 선택 · 이전 일정 → 이 장소':'외부 길찾기 선택 · 목적지');const choices=externalRoutes(previous,s,scope,platform);
   for(const choice of choices){const row=add(nav,'div');row.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0';if(choice.url){const link=add(row,'a',choice.name);link.href=choice.url;link.style.cssText='display:inline-block;padding:9px 12px;border:1px solid #9bb5aa;border-radius:8px;text-decoration:none';if(!choice.app){link.target='_blank';link.rel='noopener noreferrer';}add(row,'small',choice.kind);}else add(row,'small',choice.name+' · '+choice.unavailable);
    if(choice.app&&choice.fallback){const l=add(row,'a','웹 지도');l.href=choice.fallback;l.target='_blank';l.rel='noopener noreferrer';}
    if(choice.install){const l=add(row,'a','앱 설치');l.href=choice.install;l.target='_blank';l.rel='noopener noreferrer';}}
   if(platform!=='desktop'&&choices.some(c=>c.app))add(nav,'small','앱이 열리지 않으면 설치 여부를 확인하세요. 티맵은 앱 연결 방식이며 실제 경로는 외부 앱에서 계산합니다.');
   if(weather&&start&&pointsFor([s]).length){const date=tripDate(start,s.day);const today=s.routeZone?wallTime(Date.now(),s.routeZone).slice(0,10):localDate();if(forecastAllowed(date,today)){const b=add(a,'button','날씨 조회');b.type='button';compactAction(b,'날씨 조회');const out=add(a,'p');b.onclick=async()=>{b.disabled=true;try{const w=await forecast(s,date,today);out.textContent=w.date+' · 최저 '+w.min+'℃ / 최고 '+w.max+'℃ · '+(w.rain===null?'강수확률 없음':'강수확률 '+w.rain+'%')+' (Open-Meteo 예보)';}catch(e){out.textContent=e.message;}finally{b.disabled=false;}};}}
 return {nav,places};
}
