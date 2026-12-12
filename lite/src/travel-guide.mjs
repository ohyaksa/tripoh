import {compactAction} from './ui-icons.mjs';
import {mountGuideNotes} from './guide-notes.mjs';
import {calendarDate,daysBetween,orderedSchedules,timeBand} from './travel-home.mjs';
import {mapProvider,regionalPlaceQuery} from './map-provider.mjs';
const airport='https://www.airport.kr/sites/ap_ko/index.do',customs='https://www2.customs.go.kr/kcs/cm/cntnts/cntntsView.do?cntntsId=829&mi=2837',safety='https://www.0404.go.kr/';
const guide=(title,items,links=[])=>({title,items,links});
export const GUIDES=Object.freeze({
 preOverseas:guide('해외여행 전날',['여권·비자/입국 신고·항공권·숙소 예약 확인','여행자보험·로밍/eSIM·환전·복용약·충전기 확인','공항 터미널·출발 교통·주차대행 예약·수하물 규정 확인'],[['해외안전여행',safety]]),
 leaveOverseas:guide('공항 출발 전',['여권·휴대전화·항공권·짐 확인','항공사 출발 터미널 및 탑승 수속 마감 시간 확인','대중교통 시간 또는 주차·발레 예약 확인']),
 krDeparture:guide('한국 공항 출국',['항공사·터미널·탑승구·수하물 위탁 확인','보안검색·출국심사 및 탑승 마감 확인','면세품 인도장·수령 마감, 라운지 이용 조건·위치 확인','유심/eSIM·로밍, 환전소·환전 예약 확인','교통·공식 주차대행 접수증 보관'],[['세관 여행자 안내',customs]]),
 foreignArrival:guide('해외 공항 입국',['입국심사·필요 신고·수하물 수령 확인','현지 데이터 연결·환전/ATM·교통수단 확인','숙소 주소·이동 경로 확인'],[['해외안전여행',safety]]),
 overseasStay:guide('해외여행 중',['다음 일정·현지 날씨·환율·영업시간 확인','여권 및 소지품 보관, 필요한 약과 교통수단 확인'],[['해외안전여행',safety]]),
 foreignDeparture:guide('해외 공항 출국',['귀국 항공편·터미널·이동 시간·수속 마감 확인','수하물·면세품·세금 환급 및 신고 대상 확인','한국 도착 후 교통 또는 주차대행 차량 인수 방법 확인'],[['세관 여행자 안내',customs]]),
 krArrival:guide('한국 공항 입국',['수하물 수령·세관 신고 대상 확인','공항철도·버스·택시 또는 주차대행 차량 인수 확인','대중교통 막차·차량 인수 장소 및 접수증 확인'],[['관세청 여행자 안내',customs]]),
 airportUnknown:guide('공항 이용 예정',['항공편·공항·터미널·수하물 확인','출국/입국 방향이 확인되지 않아 상황을 직접 선택하세요.']),
 preDomestic:guide('국내여행 전날',['숙소·차량·예약·필수 준비물 확인','날씨·예상 이동시간·교통 상황 확인']),
 leaveDomestic:guide('집 출발 전',['열쇠·지갑·휴대전화·충전기·복용약·예약 확인','차량 연료/충전·타이어·하이패스 또는 승차권 확인','전기·가스·문단속 확인']),
 road:guide('고속도로 이동 예정',['교통 정체·공사·휴게소·주유/충전 계획 확인','운전자는 주행 중 화면을 조작하지 말고 동승자 또는 정차 후 확인']),
 checkin:guide('숙소 체크인 전',['예약자명·체크인 가능 시간·주차 위치 확인','신분증·보증금·조식·객실 이용 조건 확인']),
 checkout:guide('숙소 체크아웃 전',['체크아웃 시간·객실 분실물·충전기 확인','추가 결제·주차·짐 보관 여부 확인']),
 domesticStay:guide('국내여행 중',['다음 일정·영업시간·날씨·이동시간 확인','식사·휴식·주차 및 준비물 확인']),
 returnHome:guide('귀가 전·여행 마무리',['귀가 교통·휴식·남은 연료/충전 확인','분실물·영수증·지출 기록 및 사진 정리'])
});
const isOver=t=>mapProvider(t.scope)==='google';
const airportPattern=/공항|airport|空港|\b(?:ICN|GMP|PUS|CJU|KIX|NRT|HND|YGJ)\b/i;
const koreanAirport=/인천|김포|김해|제주|청주|대구|무안|양양|한국\s*공항|국내\s*공항|\b(?:ICN|GMP|PUS|CJU)\b/i;
const explicitForeign=/해외\s*공항|현지\s*공항|간사이|나리타|하네다|요나고|\b(?:KIX|NRT|HND|YGJ)\b/i;
export function classifyGuide(trip,s){
 if(Object.hasOwn(GUIDES,s?.guideStage??''))return s.guideStage;
 const name=String(s?.place??'').normalize('NFKC'),memo=String(s?.memo??'').normalize('NFKC');
 const x=name+' '+memo;
 if(/체크아웃|check[ -]?out|チェックアウト/i.test(name))return 'checkout';
 if(/체크인|check[ -]?in|チェックイン/i.test(name)&&!airportPattern.test(name))return 'checkin';
 if(airportPattern.test(name)){
  if(!isOver(trip))return 'airportUnknown';
  const kr=koreanAirport.test(name),foreign=explicitForeign.test(name);
  const dep=/출국|출발|떠남|departure|depart|出発/i.test(x),arr=/입국|도착|귀국|arrival|arrive|到着/i.test(x);
  if(dep===arr||kr===foreign)return 'airportUnknown';
  return kr?(dep?'krDeparture':'krArrival'):(dep?'foreignDeparture':'foreignArrival');
 }
 if(/고속도로|휴게소|고속도로\s*운전|\b(?:expressway|motorway|rest area)\b/i.test(name))return 'road';
 if(/^(?:집|자택)\s*(?:출발|떠나기)|^출발$/i.test(name))return isOver(trip)?'leaveOverseas':'leaveDomestic';
 if(/귀가|집\s*도착|자택\s*도착|집으로/i.test(name))return 'returnHome';
 return null;
}
const prevDate=date=>{const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(d.getTime()))return '';d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);};
const dateAt=(date,day)=>{const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(d.getTime())||!Number.isInteger(day)||day<1)return '';d.setUTCDate(d.getUTCDate()+day-1);return d.toISOString().slice(0,10);};
const mins=t=>timeBand(t)==='시간 미정'?null:Number(t.slice(0,2))*60+Number(t.slice(3,5));
export function guideTimeline(trip,rows=[]){
 if(trip.status==='여행완료'||trip.archived||!/^\d{4}-\d{2}-\d{2}$/.test(trip.start??''))return [];
 const over=isOver(trip),events=[{key:over?'preOverseas':'preDomestic',date:prevDate(trip.start),time:'',place:''},{key:over?'leaveOverseas':'leaveDomestic',date:trip.start,time:'',place:''}];
 for(const s of orderedSchedules(rows)){const key=classifyGuide(trip,s),date=dateAt(trip.start,s.day);if(key&&date&&date<=trip.end)events.push({key,date,time:mins(s.time)===null?'':s.time,place:s.place,id:s.id});}
 if(trip.end)events.push({key:'returnHome',date:trip.end,time:'',place:''});
 return events;
}
export function currentGuide(trip,rows=[],now=new Date()){
 const today=calendarDate(now),events=guideTimeline(trip,rows),over=isOver(trip);
 if(!events.length)return null;
 if(today<trip.start)return {...events[0],near:today===events[0].date,reason:today===events[0].date?'출발 전날':'출발 준비'};
 if(today>trip.end)return {key:'returnHome',date:trip.end,time:'',place:'',reason:'여행 마무리',near:false};
 const minute=now.getHours()*60+now.getMinutes();
 const timed=events.filter(e=>e.date===today&&e.time).map(e=>({...e,delta:mins(e.time)-minute}));
 // Prefer an approaching planned milestone, then a recently passed planned milestone. Not actual movement.
 const next=timed.filter(e=>e.delta>=0&&e.delta<=120).sort((a,b)=>a.delta-b.delta)[0];
 const recent=timed.filter(e=>e.delta<0&&e.delta>=-90).sort((a,b)=>b.delta-a.delta)[0];
 if(next||recent){const e=next??recent;return {...e,near:true,reason:e.delta>=0?'다가오는 예정 일정':'예정 시각 경과'};}
 const first=orderedSchedules(rows).find(s=>s.day===daysBetween(trip.start,today)+1&&mins(s.time)!==null);
 if(today===trip.start&&(!first||minute<mins(first.time)))return {...events[1],near:true,reason:'출발일'};
 return {key:over?'overseasStay':'domesticStay',date:today,time:'',place:'',near:false,reason:'여행일'};
}
const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e;};
const link=(p,label,url)=>{const a=add(p,'a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';};
export function airportChoice(place){const name=String(place??'');const matches=[['ICN',/인천|\bICN\b/i],['GMP',/김포|\bGMP\b/i],['PUS',/김해|\bPUS\b/i],['CJU',/제주|\bCJU\b/i]].filter(([,re])=>re.test(name));return matches.length===1?matches[0][0]:'';}
const airportSites={ICN:airport,GMP:'https://www.airport.co.kr/gimpo/index.do',PUS:'https://www.airport.co.kr/gimhae/index.do',CJU:'https://www.airport.co.kr/jeju/index.do',other:'https://www.airport.co.kr/www/index.do'};
function renderLinks(p,trip,e){
 const g=GUIDES[e.key];for(const [label,url] of g.links)link(p,label,url);
 if(['krDeparture','krArrival'].includes(e.key)){
  const sel=add(p,'select');sel.setAttribute('aria-label','안내 공항 선택');for(const [value,label] of [['','공항 미확인 · 선택'],['ICN','인천공항'],['GMP','김포공항'],['PUS','김해공항'],['CJU','제주공항'],['other','기타 한국 공항']]){const opt=add(sel,'option',label);opt.value=value;}sel.value=airportChoice(e.place);const area=add(p,'div');area.className='destination-links';const render=()=>{area.replaceChildren();const code=sel.value;if(!code){add(area,'small','공항을 선택하면 공식 안내를 확인할 수 있습니다.');return;}link(area,code==='ICN'?'인천공항 교통·주차':'공항 공식 안내',airportSites[code]);if(code==='ICN'&&e.key==='krDeparture'){link(area,'면세점·인도장','https://www.airport.kr/ap_ko/1003/subview.do');link(area,'라운지·환전·로밍','https://www.airport.kr/ap_ko/1008/subview.do');}};sel.onchange=render;render();
 }
 if(['foreignArrival','foreignDeparture','airportUnknown','checkin','checkout','road','krArrival','krDeparture'].includes(e.key)&&e.place){const q=e.place;link(p,'장소 지도','https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:q}));}
}
export function mountTravelGuide(root,trip,rows,{active=()=>root.isConnected,compact=false,api=null,member=null,autoOpen=true}={}){
 if(!guideTimeline(trip,rows).length)return null;
 const card=add(root,'details');card.className='travel-guide';const summary=add(card,'summary'),title=add(summary,'strong','여행 가이드'),when=add(summary,'small');const lead=add(card,'small');const controls=add(card,'div');controls.className='guide-controls';const select=add(controls,'select');select.setAttribute('aria-label','여행 상황 선택');for(const [key,label] of [['auto','자동 안내'],...Object.entries(GUIDES).filter(([key])=>isOver(trip)?!['preDomestic','leaveDomestic','domesticStay'].includes(key):!['preOverseas','leaveOverseas','krDeparture','foreignArrival','overseasStay','foreignDeparture','krArrival'].includes(key)).map(([key,g])=>[key,g.title])]){const o=add(select,'option',label);o.value=key;}
 const updateButton=add(controls,'button','갱신');updateButton.type='button';compactAction(updateButton,'갱신');const content=add(card,'div'),timeline=add(card,'details');add(timeline,'summary','전체 안내 타임라인');const list=add(timeline,'div');list.className='guide-timeline';
 for(const e of guideTimeline(trip,rows)){const row=add(list,'div');const date=e.date?e.date.slice(5).replace('-','/'):'날짜 미정';add(row,'small',date+(e.time?' '+e.time:'')+' · '+(e.id?'예정 일정':'날짜 기준'));const b=add(row,'button',GUIDES[e.key].title+(e.place?' · '+e.place:''));b.type='button';b.onclick=()=>{if(notes&&!notes.canSwitch())return;if(notes?.isEditing()){notes.discard();shownStage='';}select.value=e.key;manualEvent=e;update();};}
 let manualEvent=null,signature='',shownStage='',notes=null,lastSelection='auto';function update(){if(!active()||!card.isConnected)return;const auto=currentGuide(trip,rows),e=select.value==='auto'?auto:manualEvent?.key===select.value?manualEvent:{key:select.value,date:'',time:'',place:'',reason:'직접 선택'};if(!e)return;if(shownStage&&shownStage!==e.key&&notes?.isEditing()){select.value=lastSelection;return;}const changedStage=shownStage!==e.key;shownStage=e.key;lastSelection=select.value;if(changedStage)notes?.changeStage();const g=GUIDES[e.key];title.textContent=g.title;when.textContent=(e.time?'예정 '+e.time+' · ':'')+(select.value==='auto'?e.reason:'직접 선택');lead.textContent=g.items[0];const sig=[e.key,e.time,e.place,select.value].join('|');if(sig===signature)return;signature=sig;content.replaceChildren();for(const item of g.items.slice(1))add(content,'p',item);const links=add(content,'div');links.className='destination-links';renderLinks(links,trip,e);add(content,'small','등록 일정과 기기 날짜·시각 기준 안내입니다. 실제 위치·입출국·운항 상태를 확인한 것은 아닙니다. 해외 일정의 현지 시간대를 기기와 맞추세요.');}
 if(!compact&&api&&member)notes=mountGuideNotes(card,{trip,api,member,stage:()=>shownStage||currentGuide(trip,rows)?.key,active});select.onchange=()=>{if(notes&&!notes.canSwitch()){select.value=lastSelection;return;}if(notes?.isEditing()){notes.discard();shownStage='';}manualEvent=null;update();};updateButton.onclick=update;const initial=currentGuide(trip,rows);card.open=autoOpen&&!!initial?.near&&!compact;update();const timer=setInterval(()=>{if(!card.isConnected||!active()){clearInterval(timer);return;}update();},60000);return card;
}
