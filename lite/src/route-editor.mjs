import {mountWaypointEditor} from './segment-waypoint-editor.mjs';
import {normalizeWaypoints} from './segment-waypoints.mjs';
import {mountSegmentServices} from './segment-service-editor.mjs';
import {normalizeServices} from './segment-service-records.mjs';
import {mountCover} from './route-cover.mjs';
import {loadKakao,locationLink} from './map-provider.mjs';
import {countries,countryName,currencies,label,emptyPlan,checkedPlan,routeText,dayDate,assertLink} from './route-plan.mjs';
import {suggestDestination} from './multi-destination.mjs';
import {instants} from './route-time.mjs';

const presets={
 KR:['Asia/Seoul','KRW','서울 부산 수원 용인 제주 서귀포 강릉 인천 경주 대전 전주 대구 광주 속초'],
 IT:['Europe/Rome','EUR','로마 밀라노 베네치아 피렌체 나폴리'],
 CH:['Europe/Zurich','CHF','취리히 루체른 베른 인터라켄 제네바'],
 FR:['Europe/Paris','EUR','파리 리옹 니스'],JP:['Asia/Tokyo','JPY','도쿄 오사카 후쿠오카 교토 삿포로'],
 GB:['Europe/London','GBP','런던'],DE:['Europe/Berlin','EUR','베를린 뮌헨'],
 US:['','USD','뉴욕 시카고 로스앤젤레스 호놀룰루'],CA:['','CAD','밴쿠버 토론토'],AU:['','AUD','시드니 멜버른'],
 CN:['Asia/Shanghai','CNY','베이징 상하이'],TH:['Asia/Bangkok','THB','방콕 치앙마이'],VN:['Asia/Ho_Chi_Minh','VND','하노이 다낭']
};
const add=(p,t,v)=>{const e=document.createElement(t);if(v!=null)e.textContent=v;p.append(e);return e;};
const button=(p,title,fn)=>{const b=add(p,'button',title);b.type='button';b.onclick=fn;return b;};
const option=(e,k,v)=>{add(e,'option',v).value=k;};
function field(p,title,type,value=''){
 const l=add(p,'label',title),e=add(l,type==='select'?'select':'input');
 e.setAttribute('aria-label',title);if(type!=='select')e.type=type;e.value=value??'';return e;
}
function choices(el,items){
 const list=add(el.parentNode,'datalist');list.id='route-'+crypto.randomUUID();el.setAttribute('list',list.id);
 const fill=options=>{list.replaceChildren();for(const v of options)option(list,v,v);};fill(items);return fill;
}
const zones=[...new Set(['UTC',...Object.values(presets).map(p=>p[0]).filter(Boolean),...(Intl.supportedValuesOf?.('timeZone')??[])])];
export function segmentDateSummary(start,end){
 const base=(start??'미정')+' ~ '+(end??'미정');
 const parse=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return NaN;const t=Date.parse(s+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t:NaN;};
 const n=(parse(end)-parse(start))/86400000;
 return Number.isInteger(n)&&n>=0?base+' · '+n+'박 (달력 기준)':base;
}
export function mountRouteEditor(form,{trip,scope,load,loadServices,loadWaypoints}){
 const box=add(form,'details');box.className='route-editor';
 const title=add(box,'summary','② 여행지와 방문 순서 · 선택');
 const info=add(box,'p','날짜와 도시는 나중에 정해도 됩니다. 같은 도시는 한 번 등록한 후 방문을 추가하세요.');
 const country=field(box,'국가 검색','search'),countryOptions=countries.map(c=>countryName(c)+' ('+c+')');
 choices(country,countryOptions);country.placeholder='국가명 또는 두 글자 코드';
 const region=field(box,'행정구역','text'),city=field(box,'도시 검색 또는 직접 입력','search'),fillCity=choices(city,[]);
 const zone=field(box,'현지 시간대','text');choices(zone,zones);
 const money=field(box,'기본 통화','select');option(money,'','미정');for(const c of currencies)option(money,c,c);
 const code=()=>countries.find(c=>[c,countryName(c),countryName(c)+' ('+c+')'].includes(country.value.trim().toUpperCase()));
 function preset(){
  const [z='',c='',places='']=presets[code()]??[];
  zone.value=z;money.value=c;fillCity(places?places.split(' '):[]);
 }
 function home(){const domestic=scope.value==='domestic';country.value=domestic?'대한민국 (KR)':'';preset();for(const el of [country,zone,money])el.parentElement.hidden=domestic;}
 home();scope.addEventListener('change',home);country.oninput=preset;
 const searchBox=add(box,'div');searchBox.className='route-destination-search';
 const searchStatus=add(searchBox,'small');searchStatus.setAttribute('role','status');
 const searchResults=add(searchBox,'div');
 const external=add(searchBox,'a','외부 지도에서 여행지 확인');external.target='_blank';external.rel='noopener noreferrer';
 let searchSeq=0;
 const query=()=>[region.value.trim(),city.value.trim()].filter(Boolean).join(' ');
 const updateSearch=()=>{searchSeq++;searchResults.replaceChildren();searchStatus.textContent=scope.value==='domestic'?'':'Google Places는 무료 한도 초과 방지가 보장될 때까지 비활성입니다. 외부 지도 또는 직접 입력을 이용하세요.';searchButton.disabled=scope.value!=='domestic';searchButton.hidden=scope.value!=='domestic';external.href=locationLink({place:[scope.value==='domestic'?'':country.value.trim(),query()].filter(Boolean).join(' ')},scope.value);};
 const searchButton=button(searchBox,'카카오 여행지 검색',async()=>{
  const q=query();if(!q){searchStatus.textContent='행정구역 또는 도시 검색어를 입력하세요.';return;}
  const seq=++searchSeq;searchResults.replaceChildren();searchStatus.textContent='카카오 검색 중…';
  const active=()=>form.isConnected&&scope.value==='domestic'&&seq===searchSeq;
  try{
   const maps=await loadKakao();if(!active())return;
   const rows=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('검색 응답 지연')),10000);try{new maps.services.Geocoder().addressSearch(q,(data,status)=>{clearTimeout(timer);if(status===maps.services.Status.OK||status===maps.services.Status.ZERO_RESULT)resolve(data??[]);else reject(Error('카카오 검색 실패'));});}catch(e){clearTimeout(timer);reject(e);}});
   if(!active())return;
   searchStatus.textContent=rows.length?'카카오 주소 참고 결과 · 확인 후 행정구역과 도시를 직접 입력하세요.':'검색 결과 없음 · 직접 입력 또는 외부 지도 이용';
   for(const row of rows.slice(0,6)){const name=row.address_name||row.address?.address_name;if(name)add(searchResults,'p',name);}
  }catch(e){if(active())searchStatus.textContent=e.message+' · 직접 입력 또는 외부 지도 이용';}
 });
 for(const el of [region,city,country])el.addEventListener('input',updateSearch);
 scope.addEventListener('change',updateSearch);updateSearch();
 let waypoints=[],waypointOriginalIds=new Set(),waypointSchedules=[],services=[],originalIds=new Set(),plan=emptyPlan(),ready=!trip?.route,pending=false;
 const error=add(box,'p');error.setAttribute('role','alert');
 const plus=button(box,'여행지 추가',()=>{
  try{
   if(!code())throw Error('목록에서 국가를 선택하거나 국가 코드를 입력하세요.');
   const d={id:crypto.randomUUID(),countryCode:code(),region:region.value,city:city.value,zone:zone.value||null,currency:money.value||null};
   const next=checkedPlan({schema:1,destinations:[...plan.destinations,d],visits:[]},{scope:scope.value,start:'2000-01-01',end:'2000-01-01'});
   plan.destinations=next.destinations;region.value=city.value='';home();updateSearch();draw();
  }catch(e){error.textContent=e.message;}
 });
 const preview=add(box,'div');preview.className='device-route-preview';preview.setAttribute('aria-label','대표 이미지 미리보기');
 const places=add(box,'div'),path=add(box,'div'),comparison=add(box,'p');
 const newVisitIds=new Set(),persistedLocks=new Set(),segmentLabels={stay:'체류',move:'이동',mixed:'복합'};
 function draw(){
  error.textContent='';places.replaceChildren();path.replaceChildren();plus.disabled=!ready;mountCover(preview,plan,{trip});
  title.textContent='② 여행지 '+plan.destinations.filter(d=>!d.archived).length+'곳 · 방문 '+plan.visits.filter(v=>!v.archived).length+'회';
  info.textContent=routeText(plan)||'국가만 추가하거나 여행지를 미정으로 둘 수 있습니다.';
  for(const d of plan.destinations){
   const card=add(places,'article');add(card,'strong',label(d)+(d.archived?' · 보관':''));
   if(!d.archived){
    button(card,'방문 추가',()=>{if(plan.visits.some(v=>newVisitIds.has(v.id)&&!v.archived&&!v.segmentType)){error.textContent='먼저 추가한 구간의 유형을 선택하세요.';return;}const id=crypto.randomUUID();newVisitIds.add(id);plan.visits.push({id,destinationId:d.id,state:'undecided',start:null,end:null,archived:false,dateLocked:false});draw();path.lastElementChild?.scrollIntoView({block:'nearest'});});
    const more=add(card,'details');more.hidden=scope.value==='domestic'&&d.countryCode==='KR'&&d.zone==='Asia/Seoul'&&d.currency==='KRW';add(more,'summary',(d.zone||'시간대 미정')+' · '+(d.currency||'통화 미정'));
    const z=field(more,'시간대 수정','text',d.zone);z.oninput=()=>{d.zone=z.value||null;};choices(z,zones);
    const c=field(more,'통화 수정','select');option(c,'','미정');for(const k of currencies)option(c,k,k);c.value=d.currency??'';c.onchange=()=>{d.currency=c.value||null;};
   }
   button(card,d.archived?'여행지 복구':'여행지 보관',()=>{
    if(!d.archived&&plan.visits.some(v=>!v.archived&&v.destinationId===d.id)){error.textContent='방문 구간을 먼저 보관하세요.';return;}
    d.archived=!d.archived;draw();
   });
  }
  for(const [i,v] of plan.visits.entries()){
   const d=plan.destinations.find(x=>x.id===v.destinationId),row=add(path,'article');row.className='segment-legacy-card';
   const cardHead=add(row,'div');cardHead.className='segment-card-head';const photo=add(cardHead,'div');mountCover(photo,{schema:1,destinations:[{...d,archived:false}],visits:[]});const info=add(cardHead,'div');info.className='segment-card-info';const heading=add(info,'strong');const refreshHeading=()=>{heading.textContent=(i+1)+'. '+label(d)+(v.segmentType?' · '+segmentLabels[v.segmentType]:'')+(v.archived?' · 보관':'');};refreshHeading();const summary=add(info,'small',segmentDateSummary(v.start,v.end)+(v.dateLocked===true?' · 고정':''));summary.className='segment-date-summary';
   if(!v.archived){
    const type=field(row,'구간 유형','select');
    if(!v.segmentType)option(type,'','선택');for(const [key,name] of Object.entries(segmentLabels))option(type,key,name);
    type.value=v.segmentType??'';type.onchange=()=>{if(type.value)v.segmentType=type.value;else if(newVisitIds.has(v.id))delete v.segmentType;else type.value=v.segmentType??'';refreshHeading();};
    const locked=field(row,'날짜 고정','select');
    if(!Object.hasOwn(v,'dateLocked'))option(locked,'','기존 설정 없음');option(locked,'false','고정 안 함');option(locked,'true','고정');
    locked.value=Object.hasOwn(v,'dateLocked')?String(v.dateLocked):'';
    const dates=[];const refreshLock=()=>{for(const el of dates)el.disabled=v.dateLocked===true||persistedLocks.has(v.id);summary.textContent=segmentDateSummary(v.start,v.end)+(v.dateLocked===true?' · 고정':'');};
    for(const [k,name] of [['start','방문 시작'],['end','방문 종료']]){
     const input=field(row,name,'date',v[k]);dates.push(input);input.oninput=()=>{v[k]=input.value||null;refreshLock();};
    }
    locked.onchange=()=>{if(!locked.value){locked.value=Object.hasOwn(v,'dateLocked')?String(v.dateLocked):'';return;}if(locked.value==='true'&&(!v.start||!v.end||v.start>v.end)){error.textContent='시작일과 종료일을 확인한 후 날짜를 고정하세요.';locked.value=Object.hasOwn(v,'dateLocked')?String(v.dateLocked):'';return;}v.dateLocked=locked.value==='true';refreshLock();};
    if(persistedLocks.has(v.id))add(row,'small','날짜를 변경하려면 고정을 해제하여 저장한 후 다시 수정하세요.');
    refreshLock();
    for(const [delta,text] of [[-1,'위로'],[1,'아래로']]){
     const j=i+delta;button(row,text,()=>{[plan.visits[i],plan.visits[j]]=[plan.visits[j],v];draw();}).disabled=!plan.visits[j];
    }
   }
   if(loadServices)mountSegmentServices(row,{visit:v,plan,records:services,originalIds});
   if(loadWaypoints)mountWaypointEditor(row,{visit:v,rows:waypoints,originalIds:waypointOriginalIds,schedules:waypointSchedules,scope});
   button(row,v.archived?'구간 복구':'구간 보관',()=>{if(d.archived){error.textContent='여행지를 먼저 복구하세요.';return;}v.archived=!v.archived;draw();});
  }
 }
 async function fetchRoute(){
  if(pending)return;pending=true;
  try{
   const next=await load(trip);
   const nextServices=!ready&&loadServices?await loadServices(trip,next):[];
   const nextWaypoints=!ready&&loadWaypoints?await loadWaypoints(trip,next):{rows:[],schedules:[]};
   if(!form.isConnected)return;
   if(!ready){plan=structuredClone(next);for(const v of plan.visits)if(v.dateLocked===true)persistedLocks.add(v.id);services=structuredClone(nextServices);waypoints=structuredClone(nextWaypoints.rows);waypointOriginalIds=new Set(waypoints.map(w=>w.id));waypointSchedules=structuredClone(nextWaypoints.schedules);originalIds=new Set(services.map(r=>r.id));ready=true;draw();}
   else comparison.textContent='서버 경로 · '+(routeText(next)||'미정')+' / 입력 경로 · '+(routeText(plan)||'미정')+' · 입력을 복사한 뒤 취소하고 새로고침하세요.';
  }catch(e){error.textContent=e.message;}finally{pending=false;}
 }
 draw();if(!ready){plus.disabled=true;info.textContent='저장된 경로 확인 중';void fetchRoute();}
 if(trip)button(box,'최신 경로와 비교',fetchRoute);
 if(trip&&!Number.isSafeInteger(trip.scheduleRevision)){
  const msg=add(box,'small','이전 여행입니다. 여행 관리에서 전체 백업과 일정 관리 활성화를 마친 후 경로를 추가할 수 있습니다.');
  plus.disabled=true;box.prepend(msg);box.insertBefore(title,msg);
 }
 return {value(data){
  if(!ready)throw Error('경로 조회 후 저장하세요.');
  if(city.value.trim()||region.value.trim()||country.value.trim()&&scope.value!=='domestic')throw Error('입력한 여행지를 추가하거나 검색어를 지워 주세요.');
  if(plan.visits.some(v=>newVisitIds.has(v.id)&&!v.archived&&!v.segmentType))throw Error('새 구간의 유형을 선택하세요.');
  return checkedPlan({...plan,visits:plan.visits.map((v,order)=>({...v,order}))},data);
 },serviceValue(data,checked){return normalizeServices(services,checked,data,currencies);},waypointValue(data,checked){return normalizeWaypoints(waypoints,checked,data,waypointSchedules);}};
}

export function mountScheduleLink(form,{trip,plan,schedules,source,day,time,isEdit}){
 if(!plan)return {fields:()=>({}),context:trip};
 const group=add(form,'div');group.className='route-link';
 const picker=field(group,'연결 여행지와 방문 구간','select'),hint=add(group,'small');
 const map=new Map([['',{destinationId:null,visitId:null}]]);
 option(picker,'','여행지 미정');
 for(const d of plan.destinations){
  if(d.archived&&source.destinationId!==d.id)continue;
  option(picker,'d'+d.id,label(d));map.set('d'+d.id,{destinationId:d.id,visitId:null});
  for(const v of plan.visits.filter(v=>v.destinationId===d.id&&(!v.archived||source.visitId===v.id))){
   option(picker,'v'+v.id,(v.order+1)+'번 · '+label(d)+' / '+(v.start??'미정')+' ~ '+(v.end??'미정'));
   map.set('v'+v.id,{destinationId:d.id,visitId:v.id});
  }
 }
 const arrival=add(group,'details');add(arrival,'summary','도착지와 현지 시각 · 이동 일정만');
 const end=field(arrival,'도착 여행지','select');option(end,'','지정 안 함');
 for(const d of plan.destinations.filter(d=>!d.archived))option(end,d.id,label(d));
 end.value=source.arrival?.destinationId??'';
 const endDate=field(arrival,'도착 현지 날짜','date',source.arrival?.date);
 const endTime=field(arrival,'도착 현지 시각','time',source.arrival?.time);
 arrival.open=!!source.arrival;end.disabled=endDate.disabled=endTime.disabled=picker.disabled;
 const context={...trip},get=()=>map.get(picker.value);
 let manual=isEdit||!!source.destinationId;
 const key=v=>v.visitId?'v'+v.visitId:v.destinationId?'d'+v.destinationId:'';
 picker.value=key(source);picker.disabled=isEdit&&(source.done||source.timeFixed);
 function refresh(){
  const n=Number(day.value);if(!Number.isInteger(n)||n<1||n>366)return;
  const date=dayDate(trip,n);
  const prior=schedules.filter(s=>s.id!==source.id&&s.destinationId&&(s.day<n||s.day===n&&s.time&&s.time<time.value)).sort((a,b)=>a.day-b.day||a.time.localeCompare(b.time)).at(-1);
  const tip=suggestDestination({plan,day:date,previousId:prior?.destinationId});
  if(!manual)picker.value=tip.kind==='auto'?key(tip):'';
  const d=plan.destinations.find(x=>x.id===get()?.destinationId);
  Object.assign(context,{country:'',region:'',area:''},trip,d?{country:countryName(d.countryCode),region:d.region,area:[d.region,d.city].filter(Boolean).join(' '),scope:d.countryCode==='KR'?'domestic':'overseas'}:{});
  const suggested=plan.destinations.find(x=>x.id===tip.destinationId);
  hint.textContent=d?[d.zone?'구간 시간대 '+d.zone:'시간대 미정',d.currency?'구간 통화 '+d.currency:'통화 미정',manual?'직접 선택':'확정 구간 자동 연결','실제 장소가 다른 경우 연결 여행지를 확인하세요.'].filter(Boolean).join(' · '):tip.kind==='ambiguous'?'후보가 여러 곳입니다. 직접 선택하세요.':tip.kind==='recommend'?'추천 · '+label(suggested)+' (선택해야 연결됩니다)':'미정으로 저장할 수 있습니다.';
 }
 picker.onchange=()=>{manual=true;refresh();};day.addEventListener('input',refresh);time.addEventListener('input',refresh);refresh();
 return {context,fields(row){
  const link=get();if(!link)throw Error('여행지 선택 확인');
  assertLink({...row,...link},plan,trip);
  const d=plan.destinations.find(x=>x.id===link.destinationId);
  if(d?.zone&&row.time&&!instants(dayDate(trip,row.day),row.time,d.zone).length)throw Error('시각이 서머타임 전환으로 존재하지 않습니다. 현지 시각을 확인하세요.');
  const result=isEdit&&!source.destinationId&&!link.destinationId?{}:{...link};
  if(end.value){
   const dest=plan.destinations.find(x=>x.id===end.value);
   if(!d?.zone||!dest?.zone||!endDate.value||!endTime.value||!row.time)throw Error('출발·도착 여행지의 시간대 및 현지 날짜와 시각이 필요합니다.');
   const a=instants(dayDate(trip,row.day),row.time,d.zone),b=instants(endDate.value,endTime.value,dest.zone);
   if(a.length!==1||b.length!==1||a[0]>b[0])throw Error('출발·도착 시각 순서와 서머타임을 확인하세요.');
   result.arrival={destinationId:dest.id,date:endDate.value,time:endTime.value};
  }else if(source.arrival)result.arrival=null;
  return result;
 }};
}

