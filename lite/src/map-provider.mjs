import {compactAction,mountContextPopup} from './ui-icons.mjs';
import {validKakaoPlaceUrl} from './core.mjs';
// TripOh map provider, based on the legacy domestic Kakao / overseas Google split.
// V40: owner-approved original public Web SDK key; no paid fallback or REST/admin key.
export const mapProvider=scope=>['domestic','kr'].includes(scope)?'kakao':['overseas','global'].includes(scope)?'google':null;
export const validCoords=s=>!!s&&Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&Math.abs(s.lat)<=90&&Math.abs(s.lng)<=180;
const query=s=>[s.routePlace,s.place,s.address].filter(Boolean).join(' ')||'지도';
const kakaoPoint=s=>encodeURIComponent(String(s.place||s.address||'장소').replaceAll(',',' '))+','+s.lat+','+s.lng;
export function locationLink(s,scope='overseas'){
 if(mapProvider(scope)==='kakao'&&validKakaoPlaceUrl(s?.kakaoPlaceUrl))return s.kakaoPlaceUrl;
 if(mapProvider(scope)==='kakao')return 'https://map.kakao.com/link/'+(validCoords(s)?'map/'+kakaoPoint(s):'search/'+encodeURIComponent(query(s)));
 return 'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:validCoords(s)?s.lat+','+s.lng:query(s)});
}
export function legLink(a,b,scope='overseas'){
 if(mapProvider(scope)==='kakao'){
  if(validCoords(a)&&validCoords(b))return 'https://map.kakao.com/link/from/'+kakaoPoint(a)+'/to/'+kakaoPoint(b);
  if(validCoords(b))return 'https://map.kakao.com/link/to/'+kakaoPoint(b);
  return locationLink(b,scope);
 }
 const loc=s=>validCoords(s)?s.lat+','+s.lng:query(s);
 return 'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',origin:loc(a),destination:loc(b)});
}
// Google Maps URLs are free, keyless links; keep mobile-browser waypoint limit at 3.
export function googleDayLinks(rows){
 const places=rows.filter(s=>validCoords(s)||String(s.place??s.address??'').trim());if(!places.length)return [];
 if(places.length===1)return [{from:1,to:1,url:locationLink(places[0],'overseas')}];
 const loc=s=>validCoords(s)?s.lat+','+s.lng:query(s),out=[];
 for(let i=0;i<places.length-1;i+=4){const end=Math.min(i+4,places.length-1);const p={api:'1',origin:loc(places[i]),destination:loc(places[end])};if(end>i+1)p.waypoints=places.slice(i+1,end).map(loc).join('|');const url='https://www.google.com/maps/dir/?'+new URLSearchParams(p);if(url.length>2048){for(let j=i;j<end;j++){const link=legLink(places[j],places[j+1],'overseas');if(link.length<=2048)out.push({from:j+1,to:j+2,url:link});}}else out.push({from:i+1,to:end+1,url});}
 return out;
}
// External navigation is separate from the embedded map provider.
// No paid routing API; apps calculate routes after a deliberate user click.
const navName=s=>String(s?.place||s?.address||'장소');
const navParams=o=>new URLSearchParams(o).toString();
export function navPlatform(ua='',touch=0){
 if(/Android/i.test(ua))return 'android';
 if(/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/i.test(ua)&&touch>1))return 'ios';
 return 'desktop';
}
export function naverWebRoute(a,b){
 if(!validCoords(a)||!validCoords(b))return 'https://map.naver.com/p/search/'+encodeURIComponent(query(b));
 return 'https://m.map.naver.com/route.nhn?'+navParams({menu:'route',sname:navName(a),sx:a.lng,sy:a.lat,ename:navName(b),ex:b.lng,ey:b.lat,pathType:0,showMap:'true'});
}
export function naverAppRoute(a,b){
 if(!validCoords(b))return null;
 const p={dlat:b.lat,dlng:b.lng,dname:navName(b),appname:'https://ohyaksa.github.io/tripoh/'};
 if(validCoords(a))Object.assign(p,{slat:a.lat,slng:a.lng,sname:navName(a)});
 return 'nmap://route/car?'+navParams(p);
}
export function tmapAppRoute(a,b,platform){
 if(!validCoords(b)||!['android','ios'].includes(platform))return null;
 const p=platform==='android'?{goalname:navName(b),goalx:b.lng,goaly:b.lat,reqCoordType:'WGS84',resCoordType:'WGS84'}:{rGoName:navName(b),rGoX:b.lng,rGoY:b.lat};
 if(validCoords(a))Object.assign(p,platform==='android'?{startx:a.lng,starty:a.lat}:{rStX:a.lng,rStY:a.lat});
 return 'tmap://route?'+navParams(p);
}
export function externalRoutes(a,b,scope,platform='desktop'){
 const provider=mapProvider(scope),both=validCoords(a)&&validCoords(b);
 const domestic=[
  {id:'kakao',name:'카카오맵',url:validKakaoPlaceUrl(b?.kakaoPlaceUrl)?b.kakaoPlaceUrl:a?legLink(a,b,'domestic'):validCoords(b)?'https://map.kakao.com/link/to/'+kakaoPoint(b):locationLink(b,'domestic'),kind:validKakaoPlaceUrl(b?.kakaoPlaceUrl)?'장소 연결':both?'구간 길찾기':validCoords(b)?'목적지 길찾기':'장소 검색'},
  {id:'naver',name:'네이버지도',url:platform!=='desktop'&&validCoords(b)?naverAppRoute(a,b):naverWebRoute(a,b),app:platform!=='desktop'&&validCoords(b),fallback:naverWebRoute(a,b),kind:both?'구간 길찾기':platform!=='desktop'&&validCoords(b)?'목적지 길찾기':'장소 검색'},
  {id:'tmap',name:'티맵',url:tmapAppRoute(a,b,platform),app:true,install:platform==='android'?'https://play.google.com/store/apps/details?id=com.skt.tmap.ku':platform==='ios'?'https://apps.apple.com/app/id431589174':null,kind:both?'구간 길찾기':'목적지 길찾기',unavailable:!validCoords(b)?'도착지 좌표 필요':'스마트폰 티맵 앱 필요'}
 ];
 const overseas=[{id:'google',name:'Google Maps',url:a?legLink(a,b,'overseas'):'https://www.google.com/maps/dir/?'+navParams({api:'1',destination:validCoords(b)?b.lat+','+b.lng:query(b)}),kind:a?'구간 길찾기':'목적지 길찾기'}];
 return provider==='kakao'?domestic:provider==='google'?overseas:[...domestic,...overseas];
}

let key='',pending=null;
export function configureKakao(value){key=typeof value==='string'&&/^[a-f0-9]{32}$/i.test(value)?value:'';}
export function hasKakaoConfig(){return !!key;}
export function loadKakao(){
 if(!key)return Promise.reject(Error('카카오 지도 SDK 설정이 필요합니다. 외부 카카오맵은 이용할 수 있습니다.'));
 if(pending)return pending;
 pending=new Promise((resolve,reject)=>{
  const script=document.createElement('script');let settled=false;
  const finish=(error,maps)=>{if(settled)return;settled=true;clearTimeout(timer);if(error){script.remove();reject(error);}else resolve(maps);};
  const timer=setTimeout(()=>finish(Error('카카오 지도 연결 시간 초과')),12000);
  const ready=()=>{try{const maps=globalThis.kakao?.maps;if(!maps?.load)throw Error('카카오 지도 SDK 연결 오류 · 허용 도메인과 무료 사용 설정 확인');maps.load(()=>maps.services?finish(null,maps):finish(Error('카카오 장소 검색 서비스 미설정')));}catch(e){finish(e);}};
  script.src='https://dapi.kakao.com/v2/maps/sdk.js?'+new URLSearchParams({appkey:key,libraries:'services',autoload:'false'});
  script.async=true;script.onload=ready;script.onerror=()=>finish(Error('카카오 지도 SDK 연결 실패 · 도메인, API 활성화 또는 무료 쿼터 확인'));
  document.head.append(script);
 }).catch(e=>{pending=null;throw e;});return pending;
}
const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e;};
const point=(maps,s)=>new maps.LatLng(s.lat,s.lng);
export async function renderKakaoMap(root,points){
 if(!points.length)return false;
 let host;const status=add(root,'small','카카오 지도 연결 중');try{
  const maps=await loadKakao();if(!root.isConnected)return false;
  host=add(root,'div');host.dataset.routeKakaoMap='true';host.style.cssText='width:100%;height:280px;margin:8px 0;border-radius:8px;overflow:hidden';
  const map=new maps.Map(host,{center:point(maps,points[0]),level:5});
  const bounds=new maps.LatLngBounds();let info;
  for(const s of points){const pos=point(maps,s);bounds.extend(pos);const badge=document.createElement('button');badge.type='button';badge.textContent=String(s.number);badge.title=s.place;badge.style.cssText='padding:0;width:26px;height:26px;border-radius:50%;background:#236b59;color:white;border:2px solid white;font-weight:bold;cursor:pointer;';
   badge.onclick=()=>{info?.close();const c=document.createElement('div');c.style.cssText='padding:8px;min-width:120px;max-width:240px;';c.textContent=s.number+'. '+s.time+' '+s.place;info=new maps.InfoWindow({position:pos,content:c,removable:true});info.open(map);};
   new maps.CustomOverlay({position:pos,content:badge,yAnchor:.5,map});
  }
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(b.number!==a.number+1)continue;new maps.Polyline({map,path:[point(maps,a),point(maps,b)],strokeWeight:b.done===true?6:3,strokeColor:b.done===true?'#17634c':'#276a58',strokeOpacity:.85,endArrow:true});}
  let previousSize='';const fit=()=>{if(!host.isConnected)return;const w=host.clientWidth,h=host.clientHeight;if(!w||!h){previousSize='';return;}const size=w+'x'+h;if(size===previousSize)return;previousSize=size;map.relayout();if(points.length>1&&points.some(s=>s.lat!==points[0].lat||s.lng!==points[0].lng))map.setBounds(bounds);else map.setCenter(point(maps,points[0]));};
  fit();if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(()=>{if(!host.isConnected){observer.disconnect();return;}fit();});observer.observe(host);}
  status.textContent='카카오맵 · 일정 번호와 직선 이동 방향 (도로 경로 아님)';return true;
 }catch(e){host?.remove();if(root.isConnected)status.textContent=e.message;return false;}
}
// Based on legacy Places.keywordSearch (six candidates), Geocoder.addressSearch and coord2Address.
// Use saved destination, not device location. Do not infer city from the trip title.
const cleanSearch=v=>String(v??'').trim().replace(/\s+/g,' ');
const normSearch=v=>cleanSearch(v).normalize('NFKC').toLocaleLowerCase();
const broadRegion=new Set(['아시아','유럽','북아메리카','남아메리카','오세아니아','아프리카','수도권','충청권','전라도','경상도','강원도']);
export function tripSearchRegions(trip={}){
 const area=cleanSearch(trip.area),region=cleanSearch(trip.region),country=cleanSearch(trip.country),domestic=mapProvider(trip.scope)==='kakao';
 const values=domestic?[area||region]:[country||(!area||!broadRegion.has(region)?region:''),area];
 return values.filter(Boolean).filter((v,i,a)=>a.findIndex(x=>normSearch(x)===normSearch(v))===i).filter((v,i,a)=>!a.some((x,j)=>j!==i&&normSearch(x).length>normSearch(v).length&&normSearch(x).includes(normSearch(v))));
}
// Domestic grouping labels are not literal locality names. Rank returned addresses
// rather than corrupting the provider keyword. This is a preference, not a hard filter.
const domesticRegionPrefixes=Object.freeze({
 '수도권':['서울','경기','인천'],
 '강원도':['강원'],
 '충청권':['충북','충남','충청','대전','세종'],
 '전라도':['전북','전남','전라','광주'],
 '경상도':['경북','경남','경상','부산','대구','울산'],
 '제주도':['제주']
});
export function domesticSearchGroup(trip={}){
 if(mapProvider(trip.scope)!=='kakao')return '';
 const label=cleanSearch(trip.area)||cleanSearch(trip.region);
 return Object.hasOwn(domesticRegionPrefixes,label)?label:'';
}
export function prioritizeDomesticResults(rows,trip={},regional=true){
 const group=regional?domesticSearchGroup(trip):'';
 if(!group)return {rows,group:'',matched:0};
 const prefixes=domesticRegionPrefixes[group];
 const matches=p=>[p.address_name,p.road_address_name].some(a=>prefixes.some(prefix=>cleanSearch(a).startsWith(prefix)));
 const first=rows.filter(matches),rest=rows.filter(p=>!matches(p));
 return {rows:[...first,...rest],group,matched:first.length};
}
export function regionalPlaceQuery(value,trip={},regional=true){
 const q=cleanSearch(value).replace(/ · (?:체크인|체크아웃|숙소 출발|숙소 복귀)$/,'');if(!q)return '';
 if(!regional||domesticSearchGroup(trip))return q;
 const missing=tripSearchRegions(trip).filter(v=>!normSearch(q).includes(normSearch(v)));
 return [...missing,q].join(' ');
}
function regionControl(root,trip){
 if(trip.route){
  const label=add(root,'label'),input=add(label,'input');input.type='checkbox';input.checked=true;input.setAttribute('aria-label','여행 지역 우선 검색');
  label.append(document.createTextNode('선택한 여행지 우선 검색'));return ()=>input.checked;
 }
 const regions=tripSearchRegions(trip);
 if(!regions.length){add(root,'small','여행 지역 미등록 · 장소명 그대로 검색');return ()=>false;}
 const label=add(root,'label');label.className='group-choice';const input=add(label,'input');input.type='checkbox';input.checked=true;input.setAttribute('aria-label','여행 지역 우선 검색');label.append(document.createTextNode('여행 지역 우선: '+regions.join(' · ')));
 return ()=>input.checked;
}
// User-pasted consumer-map share text only. Never resolve short URLs or persist raw payloads.
export function parseKakaoShare(value){
 if(typeof value!=='string'||value.length>4096)throw Error('공유 문구 길이를 확인하세요.');
 const lines=value.replace(/^\uFEFF/,'').split(/\r?\n|\r/).map(x=>x.trim()).filter(Boolean);
 const match=/^\[카카오맵\]\s*(.+)$/.exec(lines[0]??'');
 if(!match||lines.length!==3)throw Error('카카오맵 장소 공유 문구 전체를 붙여넣으세요.');
 const name=match[1].trim(),address=lines[1];let u;
 try{u=new URL(lines[2]);}catch{throw Error('카카오맵 공유 링크를 확인하세요.');}
 if(!name||name.length>120||address.length>300||/https?:\/\//i.test(address)||u.protocol!=='https:'||u.username||u.password||u.port||!['kko.to','map.kakao.com','place.map.kakao.com'].includes(u.hostname)||u.pathname==='/')throw Error('카카오맵 공유 형식을 확인하세요.');
 return {name,address,url:u.href};
}
export function mountKakaoPicker(form,{active=()=>form.isConnected,onPlaceSelected=()=>{},trip={}}={}){
 const get=n=>form.elements.namedItem(n);const wrap=add(form,'details');wrap.open=true;wrap.className='place-search';add(wrap,'summary','장소·주소 검색 / 지도에서 선택');
 const regional=regionControl(wrap,trip);const keyword=add(wrap,'input');keyword.type='search';keyword.placeholder='상호명 또는 장소명';keyword.setAttribute('aria-label','장소 검색어');mountSearchTerms(wrap,form,keyword);const help=mountContextPopup(wrap,{title:'검색 안내',icon:'help'}).body;add(help,'small','장소와 주소 검색은 카카오 서비스에 검색어를 전송합니다. 링크만 저장하며 검색 결과는 참고용입니다.');const status=add(wrap,'small');status.setAttribute('role','status');const results=add(wrap,'div');const host=add(wrap,'div');host.style.cssText='width:100%;height:240px;display:none';
 let maps,map,marker,seq=0,busy=false;
 const applyLink=url=>{const field=get('kakaoPlaceUrl');if(!field||!validKakaoPlaceUrl(url))return false;if(field.value!==url&&['address','phone','lat','lng'].map(get).some(e=>e?.value.trim())){if(!confirm('새 장소 링크 연결 시 기존 주소·전화·좌표를 비울까요? 취소하면 변경하지 않습니다.'))return false;for(const k of ['address','phone','lat','lng'])if(get(k))get(k).value='';}field.value=url;field.dispatchEvent(new Event('input',{bubbles:true}));status.textContent='링크 연결 완료 · 일정 제목 직접 입력';revealField(get('place')?.value.trim()?'kakaoPlaceUrl':'place');return true;};
 const revealField=name=>{const e=get(name);if(!e)return;for(let p=e.parentElement;p&&p!==form;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;e.focus();};
 const valid=()=>active()&&form.isConnected&&wrap.open;
 const setCoords=(lat,lng)=>{if(!validCoords({lat,lng}))throw Error('좌표 확인');if(map){const pos=new maps.LatLng(lat,lng);if(marker)marker.setPosition(pos);else marker=new maps.Marker({map,position:pos});map.setCenter(pos);}};
 const run=async fn=>{if(busy||!valid())return;busy=true;const n=++seq;results.replaceChildren();status.textContent='카카오 지도 요청 중…';try{maps=await loadKakao();if(!valid()||n!==seq)return;await fn(n);}catch(e){if(valid()&&n===seq)status.textContent=e.message;}finally{busy=false;}};
 const current=n=>valid()&&seq===n;
 const request=(start)=>new Promise((resolve,reject)=>{let done=false;const finish=(err,v)=>{if(done)return;done=true;clearTimeout(timer);err?reject(err):resolve(v);};const timer=setTimeout(()=>finish(Error('카카오 검색 응답 지연 · 다시 시도하거나 외부 지도 이용')),10000);try{start((data,code)=>{if(code===maps.services.Status.OK&&data?.length)finish(null,data);else if(code===maps.services.Status.ZERO_RESULT||code===maps.services.Status.OK)finish(null,[]);else finish(Error('카카오 검색 실패 · 무료 쿼터, 도메인 또는 네트워크 확인'));});}catch(e){finish(e);}});
 const button=(label,fn)=>{const b=add(wrap,'button',label);b.type='button';compactAction(b,label);b.onclick=()=>run(fn);return b;};
 const search=button('장소명 검색',async n=>{const q=keyword.value.trim()||get('place').value.trim();if(!q)throw Error('장소명을 입력하세요.');const scoped=regional(),raw=regionalPlaceQuery(q,trip,false),searchQuery=regionalPlaceQuery(q,trip,scoped);let data=await request(cb=>new maps.services.Places().keywordSearch(searchQuery,cb));if(!current(n))return;let widened=false;if(!data.length&&searchQuery!==raw){status.textContent='세부 지역 검색 결과 없음 · 장소명으로 다시 검색 중…';data=await request(cb=>new maps.services.Places().keywordSearch(raw,cb));if(!current(n))return;widened=true;}if(!data.length){status.textContent='카카오 API 검색 결과 없음 · 카카오맵 앱에는 표시될 수 있습니다. 외부 지도에서 확인 후 장소명 사용 또는 주소 검색을 이용하세요.';return;}const ranked=prioritizeDomesticResults(data,trip,scoped);const prefix=ranked.group?(ranked.matched?ranked.group+' 주소 우선 · ':'해당 권역 후보 없음 · 전국 검색 결과 · '):widened?'전국 검색 결과 · ':scoped?'여행 지역 검색 · ':'';status.textContent=prefix+'카카오맵 제공 · 장소 링크만 연결할 수 있습니다.';for(const p of ranked.rows.slice(0,6)){const lat=Number(p.y),lng=Number(p.x);if(!validCoords({lat,lng})||!p.place_name)continue;const row=add(results,'div');row.className='place-result';const b=add(row,'button',p.place_name);b.type='button';add(row,'small',p.road_address_name||p.address_name||'');if(p.phone)add(row,'small',p.phone);if(p.category_name)add(row,'small',p.category_name);b.onclick=()=>{if(!current(n))return;const url=String(p.place_url??'').replace(/^http:\/\//,'https://');if(!validKakaoPlaceUrl(url)){status.textContent='장소 연결 URL 없음 · 외부 카카오맵에서 확인하세요.';return;}if(get('kakaoPlaceUrl')){if(applyLink(url))results.replaceChildren();}else{const a=add(row,'a','카카오맵 장소 열기');a.href=url;a.target='_blank';a.rel='noopener noreferrer';status.textContent='지출 장소는 직접 입력하세요.';}};}});
 button('주소로 좌표 찾기',async n=>{const q=get('address').value.trim();if(!q){revealField('address');throw Error('외부 지도에서 확인한 도로명 주소를 입력한 후 다시 눌러 주세요.');}const data=await request(cb=>new maps.services.Geocoder().addressSearch(q,cb));if(!current(n))return;if(!data.length){status.textContent='주소 검색 결과 없음';return;}const lat=Number(data[0].y),lng=Number(data[0].x);setCoords(lat,lng);status.textContent='카카오맵 좌표 참고용 '+lat.toFixed(6)+', '+lng.toFixed(6)+' · 저장하지 않음';});
 button('지도 열기·위치 선택',()=>{host.style.display='block';const a=get('lat').value,b=get('lng').value,s={lat:a===''?NaN:Number(a),lng:b===''?NaN:Number(b)};const center=validCoords(s)?s:{lat:36.9997,lng:128.3435};if(!map){map=new maps.Map(host,{center:point(maps,center),level:validCoords(s)?5:9});maps.event.addListener(map,'click',event=>{if(!valid())return;const n=++seq,lat=event.latLng.getLat(),lng=event.latLng.getLng();setCoords(lat,lng);request(cb=>new maps.services.Geocoder().coord2Address(lng,lat,cb)).then(data=>{if(!current(n))return;if(data[0]){status.textContent='카카오맵 위치 참고용 · '+(data[0].road_address?.address_name||data[0].address?.address_name||'')+' · 저장하지 않음';}else status.textContent='지도 위치 확인 · 주소 검색 결과 없음';}).catch(e=>{if(current(n))status.textContent='지도 위치 확인 · '+e.message;});});}map.relayout();if(validCoords(s))setCoords(s.lat,s.lng);status.textContent='지도에서 위치를 누르세요.';});
 keyword.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search.click();}};
 const providerChoice=mountProviderChoice(wrap,'kakao');const external=add(wrap,'button','외부 카카오맵 검색');providerChoice.onchange=()=>{external.textContent='외부 '+providerChoice.selectedOptions[0].textContent+' 검색';external.setAttribute('aria-label',external.textContent);};external.type='button';compactAction(external,'외부 카카오맵 검색');external.onclick=()=>{openPlaceSearch(regionalPlaceQuery(keyword.value.trim()||get('place').value.trim(),trip,regional()),'domestic',status,providerChoice.value);};
 const useName=add(wrap,'button','확인한 장소명 사용');useName.type='button';compactAction(useName,'확인한 장소명 사용');useName.onclick=()=>{if(!valid()||busy)return;const name=cleanSearch(keyword.value);if(!name){status.textContent='외부 지도에서 확인한 장소명을 검색란에 입력하세요.';return;}const place=get('place');const related=['address','phone','lat','lng','kakaoPlaceUrl'].map(get).filter(Boolean);if(place.value.trim()!==name&&related.some(e=>e.value.trim())){if(!confirm('다른 장소명으로 변경합니다. 기존 주소·전화·좌표·지도 링크를 비울까요?'))return;for(const e of related)e.value='';if(marker){marker.setMap(null);marker=null;}}seq++;results.replaceChildren();place.value=name;place.dispatchEvent(new Event('input',{bubbles:true}));status.textContent='직접 입력한 일정명 사용 · 주소·좌표는 아직 확인되지 않았습니다. 지도 조회 결과는 참고용입니다.';revealField('address');};
 const share=add(wrap,'details');share.className='kakao-share-import';add(share,'summary','카카오맵 공유 정보 가져오기');const raw=add(share,'textarea');raw.rows=3;raw.maxLength=4096;raw.placeholder='[카카오맵] 장소명 / 주소 / 공유 링크';raw.setAttribute('aria-label','카카오맵 공유 문구');const analyze=add(share,'button','공유 정보 확인');analyze.type='button';compactAction(analyze,'공유 정보 확인');const preview=add(share,'div');preview.setAttribute('role','status');raw.oninput=()=>preview.replaceChildren();
 analyze.onclick=()=>{preview.replaceChildren();try{const parsed=parseKakaoShare(raw.value);add(preview,'strong',parsed.name);add(preview,'small',parsed.address);const link=add(preview,'a','카카오맵 장소 확인');link.href=parsed.url;link.target='_blank';link.rel='noopener noreferrer';add(preview,'small','링크만 연결 · 원문·주소·좌표 자동 저장 안 함');if(get('kakaoPlaceUrl')&&validKakaoPlaceUrl(parsed.url)){const use=add(preview,'button','일정에 링크 연결');use.type='button';compactAction(use,'일정에 링크 연결');use.onclick=()=>{if(!valid()||busy)return;if(applyLink(parsed.url)){raw.value='';preview.replaceChildren();}};}const useText=add(preview,'button','공유 장소명·주소 직접 적용');useText.type='button';useText.onclick=()=>{if(!valid()||busy)return;const place=get('place'),address=get('address');if(!place||!address)return;if(['place','address','phone','lat','lng','kakaoPlaceUrl'].some(k=>get(k)?.value.trim())&&!confirm('사용자가 제공한 장소명과 주소로 교체하고 기존 전화·좌표·링크를 비울까요?'))return;for(const k of ['phone','lat','lng','kakaoPlaceUrl'])if(get(k))get(k).value='';place.value=parsed.name;address.value=parsed.address;place.dispatchEvent(new Event('input',{bubbles:true}));status.textContent='사용자 제공 장소명·주소 입력 완료 · 저장 전 확인하세요.';raw.value='';preview.replaceChildren();revealField('address');};const copyLink=add(preview,'button','연결 링크 복사');copyLink.type='button';compactAction(copyLink,'연결 링크 복사');copyLink.onclick=async()=>{try{await navigator.clipboard.writeText(parsed.url);status.textContent='연결 링크 복사 완료';}catch{status.textContent='링크를 길게 눌러 복사하세요.';}};}catch(e){add(preview,'small',e.message);}};
 share.addEventListener('toggle',()=>{if(!share.open){raw.value='';preview.replaceChildren();}});
 wrap.ontoggle=()=>{if(!wrap.open){seq++;raw.value='';preview.replaceChildren();}else if(map)map.relayout();};
 if(!hasKakaoConfig()){status.textContent='내장 카카오맵 키 미연결: 외부 카카오맵에서 검색 후 장소·주소를 입력할 수 있습니다.';for(const b of wrap.querySelectorAll('button'))if(b!==external&&b!==useName&&!share.contains(b)&&!b.closest('.search-term-options'))b.disabled=true;}
}

export function categorySearchTerms(category){
 const terms={'관광':['관광명소','박물관','전망대'],'식당':['식당','현지 음식'],'카페':['카페','베이커리'],'휴게소':['휴게소','휴식 장소'],'숙박':['호텔','리조트','펜션'],'교통비':['공항','역','터미널','항구'],'장보기':['시장','마트'],'쇼핑':['시장','쇼핑몰'],'출발/귀가':['주소','건물']};
 return [...(Object.hasOwn(terms,category)?terms[category]:[])];
}
function mountSearchTerms(root,form,keyword){
 const row=add(root,'div');row.className='action-row search-term-options';
 const category=form.elements.namedItem('category');
 let previous;const refresh=()=>{const value=category?.value;if(value===previous)return;previous=value;row.replaceChildren();for(const term of categorySearchTerms(value)){const b=add(row,'button',term);b.type='button';b.onclick=()=>{keyword.value=term;keyword.focus();};}};
 category?.addEventListener('change',refresh);form.addEventListener('input',refresh);refresh();
}
export function providerSearchUrl(q,provider){
 const name=String(q??'').trim();if(!name)throw Error('검색할 장소명을 입력하세요.');
 if(provider==='naver')return 'https://map.naver.com/p/search/'+encodeURIComponent(name);
 if(provider==='kakao')return placeSearchUrl(name,'domestic');
 if(provider==='google')return placeSearchUrl(name,'overseas');
 throw Error('검색 서비스를 확인하세요.');
}
function mountProviderChoice(root,defaultProvider){
 const label=add(root,'label','외부 검색 서비스');const select=add(label,'select');select.setAttribute('aria-label','외부 검색 서비스');
 for(const [value,name] of [['kakao','카카오맵'],['google','Google Maps'],['naver','네이버지도']]){const o=add(select,'option',name);o.value=value;}
 select.value=defaultProvider;return select;
}
export function placeSearchUrl(q,scope){const name=String(q??'').trim();if(!name)throw Error('검색할 장소명을 입력하세요.');return mapProvider(scope)==='kakao'?'https://map.kakao.com/link/search/'+encodeURIComponent(name):'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:name});}
function openPlaceSearch(q,scope,status,provider=mapProvider(scope)||'google'){try{const url=providerSearchUrl(q,provider);const a=add(document.body,'a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.click();a.remove();status.textContent='외부 지도에서 검색합니다. 선택한 장소·주소는 직접 입력하세요.';}catch(e){status.textContent=e.message;}}
export function mountExternalPlaceSearch(form,scope,trip={},{onUseName=null}={}){const wrap=add(form,'div');wrap.className='place-search';add(wrap,'strong','해외 장소 검색');const regional=regionControl(wrap,trip);const q=add(wrap,'input');q.type='search';q.setAttribute('aria-label','장소 검색어');q.placeholder='장소명 또는 주소';mountSearchTerms(wrap,form,q);const providerChoice=mountProviderChoice(wrap,'google');const b=add(wrap,'button','Google Maps 검색');providerChoice.onchange=()=>{b.textContent=providerChoice.selectedOptions[0].textContent+' 검색';b.setAttribute('aria-label',b.textContent);};b.type='button';compactAction(b,'Google Maps 검색');const status=add(wrap,'small','무료 외부 지도 검색 · 검색 결과 자동 입력은 지원하지 않습니다.');b.onclick=()=>openPlaceSearch(regionalPlaceQuery(q.value.trim()||form.elements.namedItem('place').value,trip,regional()),trip.scope??scope,status,providerChoice.value);if(onUseName){const use=add(wrap,'button','확인한 장소명 입력');use.type='button';compactAction(use,'확인한 장소명 입력');use.onclick=()=>{const name=q.value.trim();if(!name){status.textContent='지도에서 확인한 장소명을 입력하세요.';return;}if(onUseName(name)===false)return;status.textContent='입력한 장소명으로 분류를 추천했습니다. 주소·좌표는 직접 확인하세요.';};}q.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();b.click();}};return wrap;}

export function mountCurrentLocation(root,scope){
 const box=add(root,'div'),button=add(box,'button','현재 위치 확인');button.type='button';const status=add(box,'small');status.setAttribute('role','status');const result=add(box,'div');let seq=0;
 button.onclick=()=>{if(!navigator.geolocation){status.textContent='이 브라우저는 위치 기능을 지원하지 않습니다.';return;}const n=++seq;button.disabled=true;result.replaceChildren();status.textContent='기기 위치 권한 확인 중…';
 navigator.geolocation.getCurrentPosition(async pos=>{if(!root.isConnected||n!==seq)return;try{const p={lat:pos.coords.latitude,lng:pos.coords.longitude,place:'현재 위치',time:'',number:'●'};if(!validCoords(p))throw Error('위치 확인 실패');status.textContent='위치 확인 · 정확도 약 '+Math.round(pos.coords.accuracy)+'m · 여행에 저장하지 않음';const link=add(result,'a',mapProvider(scope)==='kakao'?'카카오맵에서 현재 위치 보기':'Google Maps에서 현재 위치 보기');link.href=locationLink(p,scope);link.target='_blank';link.rel='noopener noreferrer';if(mapProvider(scope)==='kakao'&&hasKakaoConfig()){const target=add(result,'div');await renderKakaoMap(target,[p]);}}catch(err){if(root.isConnected)status.textContent=err.message;}finally{if(root.isConnected&&n===seq)button.disabled=false;}},()=>{if(root.isConnected&&n===seq){status.textContent='위치 권한 또는 GPS 연결을 확인하세요.';button.disabled=false;}},{enableHighAccuracy:false,timeout:10000,maximumAge:0});
 };
}
