import {mapProvider,locationLink,legLink,hasKakaoConfig,renderKakaoMap,validCoords} from './map-provider.mjs';
export {locationLink,legLink} from './map-provider.mjs';
// V29: no paid APIs. Coordinate diagram is not a navigable road route.
export function pointsFor(schedules){
 return [...schedules].sort((a,b)=>a.day-b.day||String(a.time).localeCompare(String(b.time))).map((s,i)=>({...s,number:i+1})).filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&Math.abs(s.lat)<=90&&Math.abs(s.lng)<=180);
}
const pad=n=>String(n).padStart(2,'0');
export function localDate(d=new Date()){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
export function tripDate(start,day){const d=new Date(start+'T00:00:00Z');if(!Number.isFinite(d.getTime())||!Number.isInteger(day)||day<1||day>366)throw Error('날짜 확인');d.setUTCDate(d.getUTCDate()+day-1);return d.toISOString().slice(0,10);}
export function forecastAllowed(date,today){const gap=(Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;return Number.isFinite(gap)&&gap>=0&&gap<=7;}
const cache=new Map();
export async function forecast(s,date,today=localDate(),fetcher=fetch){
 if(!forecastAllowed(date,today)||!pointsFor([s]).length)throw Error('좌표가 있고 7일 이내인 일정만 예보를 조회할 수 있습니다.');
 const key=[s.lat,s.lng,date].join('|'),prior=cache.get(key);if(prior&&Date.now()-prior.at<30*60*1000)return prior.data;
 const url='https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:String(s.lat),longitude:String(s.lng),daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',timezone:'auto',start_date:date,end_date:date});
 const response=await fetcher(url,{signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer'});if(!response.ok)throw Error('날씨 조회 실패');
 const json=await response.json(),d=json.daily,i=d?.time?.indexOf(date)??-1;
 if(i<0||![d.temperature_2m_min?.[i],d.temperature_2m_max?.[i],d.weather_code?.[i]].every(Number.isFinite))throw Error('예보 자료 없음');
 const data={date,min:d.temperature_2m_min[i],max:d.temperature_2m_max[i],code:d.weather_code[i],rain:Number.isFinite(d.precipitation_probability_max?.[i])?d.precipitation_probability_max[i]:null};cache.set(key,{at:Date.now(),data});return data;
}
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const add=(p,t,s)=>{const e=el(t,s);p.append(e);return e;};
const svg=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
export function renderRoute(root,schedules,{start,weather=true,scope}={}){
 const rows=[...schedules].sort((a,b)=>a.day-b.day||String(a.time).localeCompare(String(b.time)));
 const panel=add(root,'details');add(panel,'summary','일정 지도·이동 경로'+(weather?'·날씨':''));
 const box=add(panel,'div');let rendered=false;const provider=mapProvider(scope);
 panel.ontoggle=()=>{if(!panel.open||rendered)return;rendered=true;
  const days=[...new Set(rows.map(s=>s.day))];
  for(const day of days){const r=rows.filter(s=>s.day===day),p=pointsFor(r);add(box,'h4',day+'일차');if(p.length){
   if(provider==='kakao'){const k=add(box,'div');if(hasKakaoConfig())renderKakaoMap(k,p);else add(k,'small','카카오 지도 SDK 연결 전 · 아래 카카오맵 링크 이용 가능');}
   const chart=svg('svg',{viewBox:'0 0 320 210',role:'img','aria-label':'좌표 기반 이동 순서 개략도'});chart.style.cssText='width:100%;max-height:260px;background:#eef4f0;border-radius:8px';box.append(chart);
   const west=Math.min(...p.map(x=>x.lng)),east=Math.max(...p.map(x=>x.lng)),south=Math.min(...p.map(x=>x.lat)),north=Math.max(...p.map(x=>x.lat));
   const cos=Math.max(.01,Math.cos((north+south)/2*Math.PI/180)),dx=(east-west)*cos,dy=north-south,scale=Math.min(260/Math.max(dx,.00001),150/Math.max(dy,.00001));
   const xy=x=>[160+(x.lng-(west+east)/2)*cos*scale,105- (x.lat-(south+north)/2)*scale];
   const defs=svg('defs',{}),marker=svg('marker',{id:'route-arrow-'+day,markerWidth:7,markerHeight:7,refX:6,refY:3,orient:'auto',markerUnits:'strokeWidth'});marker.append(svg('path',{d:'M0 0 L6 3 L0 6 Z',fill:'#447d6a'}));defs.append(marker);chart.append(defs);
   for(let i=1;i<p.length;i++){if(p[i].number!==p[i-1].number+1)continue;const a=xy(p[i-1]),b=xy(p[i]);chart.append(svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:'#447d6a','stroke-width':2,'marker-end':'url(#route-arrow-'+day+')'}));}
   for(const s of p){const [x,y]=xy(s);chart.append(svg('circle',{cx:x,cy:y,r:10,fill:'#235f50',stroke:'white'}));const t=svg('text',{x,y:y+4,'font-size':10,'text-anchor':'middle',fill:'white'});t.textContent=s.number;chart.append(t);}
   add(box,'small','좌표 기반 직선 개략도 · 실제 도로 경로는 아래 지도에서 확인');
  }else add(box,'p','등록된 좌표 없음 · 장소명으로 외부 지도 검색 가능');
  for(const [i,s] of r.entries()){const a=add(box,'article');add(a,'strong',(i+1)+'. '+s.time+' '+s.place);for(const mode of provider?[scope]:['domestic','overseas']){const kakao=mapProvider(mode)==='kakao',name=kakao?'카카오맵':'Google Maps';const links=add(a,'div');const link=add(links,'a',name+' 열기');link.href=locationLink(s,mode);link.target='_blank';link.rel='noopener noreferrer';if(i){const both=validCoords(r[i-1])&&validCoords(s);const b=add(links,'a',kakao&&!both?' · 도착지 확인/길찾기':' · 이전 장소부터 길찾기');b.href=legLink(r[i-1],s,mode);b.target='_blank';b.rel='noopener noreferrer';}}
   if(weather&&start&&pointsFor([s]).length){const date=tripDate(start,s.day);if(forecastAllowed(date,localDate())){const b=add(a,'button','날씨 조회');b.type='button';const out=add(a,'p');b.onclick=async()=>{b.disabled=true;try{const w=await forecast(s,date);out.textContent=w.date+' · 최저 '+w.min+'℃ / 최고 '+w.max+'℃ · '+(w.rain===null?'강수확률 없음':'강수확률 '+w.rain+'%')+' (Open-Meteo 예보)';}catch(e){out.textContent=e.message;}finally{b.disabled=false;}};}}
  }
 }
 if(weather){const c=add(box,'small','날씨는 버튼을 눌렀을 때 좌표와 날짜만 Open-Meteo에 전송합니다. 예보는 변경될 수 있습니다.');const l=add(c,'a',' 출처');l.href='https://open-meteo.com/';l.target='_blank';l.rel='noopener noreferrer';}
 };
}
