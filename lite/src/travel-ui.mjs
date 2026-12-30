import {mountIsolatedTravelEntry} from './plan-vnext-entry.mjs';
const displayTripStatus=(trip,date)=>({'완료 대기중':'여행끝','여행완료':'일정완료'}[displayStatus(trip,date)]??displayStatus(trip,date));
const displayRegion=value=>({'강원도':'강원권','전라도':'전라권','경상도':'경상권','제주도':'제주권'}[value]??value);
import {mountWaypointSummary} from './segment-waypoint-editor.mjs';
import {foreignDisplay,formatAppliedRate} from './expense-fx.mjs';
import {mountBookingSummaries} from './segment-booking-summary.mjs';
import {mountServiceSummaries} from './segment-service-summary.mjs';
import {dayDate} from './route-plan.mjs';
import {mountRouteEditor,mountScheduleLink} from './route-editor.mjs';
import {label as routeLabel,routeText,assertLink,emptyPlan} from './route-plan.mjs';
import {localRows,zoneAt,renderConnections,routeFocus,wallTime,instants} from './route-time.mjs';
import {mountCover,catalog} from './route-cover.mjs';
import {compressImage} from './media-store.mjs';
import {independentCoverView} from './independent-cover.mjs';
import {phaseFacts,mountTripWrap,mountDayPicker,phaseLink,reveal} from './trip-phase.mjs';
import {validKakaoPlaceUrl} from './core.mjs';
import {mountLodgingPlan} from './lodging-plan-ui.mjs';
import {lodgingPlan} from './lodging-plan.mjs';
import {mountWonInput,readWon,setWon,normalizeWonFields} from './money-input.mjs';
import {mountItineraryPreview,recommendedStay} from './itinerary-planner-ui.mjs';
import {prepareItineraryChange} from './itinerary-commit-contract.mjs';
import {expenseTags,mountLedgerTags} from './group-ledger-colors.mjs';
import {mountGroupAccountingPanel} from './group-accounting-panel.mjs';
import {createTravelCopy} from './travel-copy.mjs';
import {mountExpenseFx,createDeviceRateDefaults,expenseDisplay,appendExpenseFxDetails} from './expense-fx-ui.mjs';
import {startupTrip,preferredRoute,upcomingNotice,preparationNotice,mountTravelWakeLock} from './preference-convenience.mjs';
import {scheduleCostLabel,sortVisibleTrips,countdownLabel} from './preference-display.mjs';
import {readPreferences} from './preferences.mjs';
import {tripClock,dayGroups,entryDay,todayFocus,nextPlannedAt,timed,minute,travelPresentation,todayCardStates} from './preference-timeline.mjs';
import {mountOfflineSyncPanel} from './offline-sync-panel.mjs';
import {mountOfflinePreparation} from './offline-prepare.mjs';
import {mountOfflineGuide} from './offline-guide.mjs';
import {mountGuideNotes,guideStages} from './guide-notes.mjs';
import {mountTravelGuide,GUIDES} from './travel-guide.mjs';
import {mountFx,mountDestinationInfo} from './overseas-tools.mjs';
import {iconButton,compactAction,mountContextPopup,categoryIcon,mountCategoryPicker} from './ui-icons.mjs';
import {inMemberGroup,representativeIds} from './core.mjs';
import {homeTripSections,filterTrips,tripDay,timeBand,statusLabel,expenseSeed,calendarDate,displayStatus,daysBetween,nearbySchedules,briefingSchedules,briefingTrip,orderedSchedules,regionOptions,nextPlannedSchedule} from './travel-home.mjs';
import {renderLedger,renderSettlement,sortExpenses,expenseWhen} from './ledger-stats.mjs';
import {mapProvider,mountKakaoPicker,mountExternalPlaceSearch,externalRoutes,regionalPlaceQuery,validCoords,locationLink} from './map-provider.mjs';
import {renderRoute,forecast,tripDate,forecastAllowed,segmentLabel,mountScheduleRouteTools} from './route-weather.mjs';
import {mountMenu,mountMedia,mediaReadDeadline} from './menu-media-ui.mjs';
import {renderExtras} from './extras-ui.mjs';
import {TRIP_DELETE_NOTICE} from './trip-permanent-delete.mjs';
import {MAX_ALTERNATIVES,alternativeData} from './travel-store.mjs';
// V27 minimal server-backed travel UI. No local demo fallback. All writes use the V26 repository.
export function suggestNextSchedule({day,time,durationMinutes,bufferMinutes,moveMinutes},maxDay){
 const fallback={day:Number(day),time:''};
 if(!Number.isInteger(fallback.day)||fallback.day<1||fallback.day>maxDay||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time??'')||durationMinutes==null||durationMinutes==='')return fallback;
 const parts=[durationMinutes,bufferMinutes,moveMinutes].map(v=>v==null||v===''?0:Number(v));
 if(parts.some(v=>!Number.isInteger(v)||v<0||v>10080)||parts[0]>1440||parts[1]>1440)return fallback;
 const [h,m]=time.split(':').map(Number),total=h*60+m+parts.reduce((a,b)=>a+b,0),nextDay=fallback.day+Math.floor(total/1440);
 if(nextDay>maxDay)return fallback;
 return {day:nextDay,time:String(Math.floor(total%1440/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0')};
}
export function safeNextSchedule(v,maxDay,trip,plan){
 const fallback={day:Number(v.day),time:''};
 const zones=new Set((plan?.destinations??[]).filter(d=>!d.archived).map(d=>d.zone));
 const candidate=suggestNextSchedule({...v,moveMinutes:v.manualMins},maxDay);
 if(zones.size!==1||!candidate.time)return fallback;
 try{
 const zone=[...zones][0],start=instants(dayDate(trip,Number(v.day)),v.time,zone),end=instants(dayDate(trip,candidate.day),candidate.time,zone);
 const minutes=[v.durationMinutes,v.bufferMinutes,v.manualMins].reduce((a,b)=>a+Number(b||0),0);
 if(start.length===1&&end.length===1&&end[0]-start[0]===minutes*60000)return candidate;
 }catch{}
 return fallback;
}
export function scheduleEndPreview(time,duration){
 const m=/^(\d{2}):(\d{2})$/.exec(time),n=Number(duration);
 if(!m||Number(m[1])>23||Number(m[2])>59||duration===''||!Number.isInteger(n)||n<0||n>1440)return '종료시간 미정';
 const total=Number(m[1])*60+Number(m[2])+n;
 return '예상 종료 '+(total>=1440?'다음 날 ':'')+String(Math.floor(total%1440/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0')+' (현지 시계 기준)';
}
export const SCHEDULE_CATEGORIES=['관광','식당','카페','숙박','장보기','쇼핑','교통비','통신,보험','휴게소','출발/귀가','기타'];
export const CATEGORIES=['식당','카페/간식','장보기','교통비','숙박비','관광비/입장료','통신/보험비','기념품','쇼핑','지인 선물비용','타인 물건 구입비용','기타비용'];
import {classifyPlace,suggestedBudget} from './place-category.mjs';
const EXCLUDED=new Set(['쇼핑','지인 선물비용','타인 물건 구입비용']);
export function totals(schedules,expenses){
 const sum=(a,k)=>a.reduce((n,x)=>n+Number(x[k]||0),0);
 const mixed=[...schedules.map(x=>x.budgetCategory),...expenses.map(x=>x.cat)].some(x=>['쇼핑·기념품','기념품·쇼핑'].includes(x));
 return {budget:sum(schedules,'budget'),actual:sum(expenses,'amount'),pureBudget:mixed?null:sum(schedules.filter(x=>!EXCLUDED.has(x.budgetCategory)),'budget'),pureActual:mixed?null:sum(expenses.filter(x=>!EXCLUDED.has(x.cat)),'amount')};
}
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
const add=(p,t,s)=>{const e=node(t,s);p.append(e);return e;};
const fmt=n=>n===null?'분류 검토 필요':Number(n).toLocaleString('ko-KR')+'원';
const options=(values)=>values.map(x=>typeof x==='string'?{value:x,label:x}:x);
function decorateDashboardButton(button,label,info='확인 불가'){
 info=info||'확인 불가';
 button.dataset.registration=info==='등록됨'?'registered':info==='미등록'?'empty':info==='해당없음'?'not-applicable':'unknown';button.style.setProperty('min-height','46px','important');button.style.setProperty('height','46px','important');button.style.minWidth='0';button.style.boxSizing='border-box';
 const keys={'여행일정':'calendar','여행지도':'pin','교통·차량':'transport','숙박·예약':'lodging','경비관리':'wallet','여행준비':'checklist','주문관리':'utensils','여행기록':'camera','여행통계':'coins'};
 iconButton(button,keys[label],label,label);
 const face=button.querySelector('.compact-face'),svg=face.querySelector('svg'),name=face.querySelector('.compact-label');
 const top=node('span');top.className='dashboard-icon-row';Object.assign(top.style,{display:'flex',alignItems:'center',justifyContent:'center',gap:'4px',height:'16px',maxWidth:'100%',minWidth:'0',overflow:'hidden'});
 top.append(svg);Object.assign(svg.style,{width:'16px',height:'16px',flexShrink:'0'});if(info){const value=add(top,'span',info);value.className='dashboard-menu-info';value.setAttribute('aria-hidden','true');Object.assign(value.style,{fontSize:'10px',lineHeight:'12px',whiteSpace:'nowrap',minWidth:'0',overflow:'hidden',textOverflow:'ellipsis'});}
 face.prepend(top);Object.assign(face.style,{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:'1px',width:'100%'});name.style.setProperty('font-size','13px','important');name.style.setProperty('line-height','16px','important');name.style.whiteSpace='nowrap';button.style.setProperty('padding-block','2px','important');button.title=info?label+' · '+info:label+' · 등록 상태 확인 필요';
}

export function mountTravel(root,api,member,{status,isCurrent,onPanel=()=>{},onGroups=()=>{},offlinePrepare=null,offlineScope=null,incomingPlace=''}){
 if(api.travel?.planVNext)return mountIsolatedTravelEntry(root,api.travel,{status,isCurrent,member,groups:()=>api.groups()});
 const master=member.role==='master', store=api.travel,rateDefaults=createDeviceRateDefaults(member.uid),travelCopy=createTravelCopy();
 let stopClock=()=>{},displayDate='',entryPreference='';
 let submenuTarget='',startupPending=true,releaseWake=()=>{};let alive=true,seq=0,selected='',lastEntered='',loaded=null,tripList=[],groups=[],roster=[],stopWatch=null,changed=false,viewTab='dashboard',dayFilter='auto',ledgerTab='expenses',extrasTab='notices',homeSeq=0,refreshSeq=0;
 const active=()=>alive&&isCurrent();
 const cardPlans=new Map(),coverReads=new Map();const routeSearch=new Map();let searchEpoch=0,registrationSeq=0;
 function readCover(t,{strict=false}={}){if(!api.media?.getCover)return Promise.resolve(null);if(!coverReads.has(t.id)){const pending=Promise.resolve().then(()=>api.media.getCover(t.id)).catch(e=>{if(coverReads.get(t.id)===pending)coverReads.delete(t.id);throw e;});coverReads.set(t.id,pending);}const pending=coverReads.get(t.id);return strict?pending:pending.catch(()=>null);}
 function bindCoverEdit(cover,t,{inDetail=false}={}){
  if(!master||t.archived||t.status==='여행완료'||!api.media?.saveCover)return;
  let timer=null,start=null,suppress=false;
  const cancel=()=>{clearTimeout(timer);timer=null;};
  const edit=async()=>{if(!leaveAllowed())return;if(!inDetail||selected!==t.id){viewTab='dashboard';await select(t.id);}if(!active()||selected!==t.id)return;const tools=detail.querySelector('.device-cover-tools');if(!tools)return;tools.hidden=false;tools.open=true;const summary=[...tools.querySelectorAll('summary')].find(x=>x.textContent==='독립 대표사진 등록');if(summary){summary.parentElement.open=true;summary.scrollIntoView({block:'center'});summary.focus();}};if(inDetail){cover.tabIndex=0;cover.setAttribute('role','button');cover.setAttribute('aria-label','대표사진 편집 · 길게 누르기');cover.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();edit().catch(error);}});}
  cover.addEventListener('pointerdown',e=>{cancel();suppress=false;start=[e.clientX,e.clientY];timer=setTimeout(()=>{suppress=true;edit().catch(error);},550);});
  cover.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>10)cancel();});
  for(const name of ['pointerup','pointercancel','pointerleave'])cover.addEventListener(name,cancel);
  cover.addEventListener('contextmenu',e=>e.preventDefault());
  cover.addEventListener('click',e=>{if(suppress||!cover.querySelector('img:not([hidden])')){e.preventDefault();e.stopPropagation();if(!suppress)edit().catch(error);suppress=false;}});
 }
 async function tripCoverPhoto(t){
  const own=await readCover(t);if(own)return independentCoverView(own);
  const c=t.route?.cover;if(!c||!api.media?.list)return null;
  const p=(await api.media.list(t.id,c.scheduleId,false)).find(p=>p.id===c.slot);
  return p?{id:p.id,src:p.image}:null;
 }
 function cardPlan(t){
  const key=t.id+'/'+t.route.revision;
  if(!cardPlans.has(key))cardPlans.set(key,store.getRoute(t).catch(e=>{cardPlans.delete(key);throw e;}));
  return cardPlans.get(key);
 }
 const error=e=>{if(active())status(e?.message??String(e));};
 const home=add(root,'div');home.className='trip-home';const briefing=add(home,'div');briefing.className='home-briefing';briefing.hidden=true;const heading=add(home,'h3','여행 목록');const filters=add(home,'details');filters.className='trip-filters';add(filters,'summary','국내·해외 / 연도 / 상태 / 그룹 필터');const filter=add(filters,'select');filter.setAttribute('aria-label','국내 해외 필터');for(const [v,l] of [['all','전체 여행'],['domestic','국내 여행'],['overseas','해외 여행']]){const o=add(filter,'option',l);o.value=v;}const year=add(filters,'select'),state=add(filters,'select'),group=add(filters,'select');year.setAttribute('aria-label','여행 연도');state.setAttribute('aria-label','여행 상태');group.setAttribute('aria-label','여행 그룹');group.hidden=!master;if(!master){home.insertBefore(group,briefing);}for(const [val,label] of [['all','모든 상태'],['계획중','계획 중'],['여행중','여행 중'],['완료 대기중','여행끝'],['여행완료','일정완료']]){const o=add(state,'option',label);o.value=val;}const search=add(filters,'input');search.type='search';search.placeholder='여행명·지역 검색';search.setAttribute('aria-label','여행 검색');search.oninput=()=>{const epoch=++searchEpoch;renderCards();if(!search.value.trim())return;Promise.allSettled(filterTrips(tripList,{scope:filter.value,year:year.value,group:group.value}).filter(t=>t.route&&store.getRoute).map(async t=>{const plan=await cardPlan(t);if(active()&&epoch===searchEpoch)routeSearch.set(t.id,routeText(plan,{publicOnly:!master}));})).then(()=>{if(active()&&epoch===searchEpoch&&!selected)renderCards();});};const picker=add(filters,'select');picker.hidden=true;picker.setAttribute('aria-label','여행 선택');const grouping=add(home,'select');grouping.setAttribute('aria-label','여행 목록 분류');for(const [value,label] of [['year','연도별로 보기'],['region','지역별로 보기']]){const o=add(grouping,'option',label);o.value=value;}const cards=add(home,'div');cards.className='trip-cards';
 const listBar=add(home,'div'),archiveBar=add(home,'div'),sync=add(root,'div'),editor=add(root,'div'),detail=add(root,'div');const back=add(root,'nav');back.className='focus-back';back.setAttribute('aria-label','여행 목록으로 돌아가기');back.hidden=true;root.insertBefore(back,sync);const backButton=add(back,'button','← 여행 목록');backButton.type='button';iconButton(backButton,'back','← 여행 목록');const backTitle=add(back,'h3','');backTitle.className='focus-title';const settingsButton=add(back,'button',master?'설정·여행관리':'설정');settingsButton.type='button';settingsButton.className='settings-link';settingsButton.onclick=()=>{if(!leaveAllowed())return;const manage=detail.querySelector('.manage-actions');if(master&&manage){manage.open=!manage.open;if(manage.open)reveal(manage);}else onPanel('settingsPanel');};const shareButton=add(back,'button','공유·초대');shareButton.type='button';shareButton.hidden=!master;shareButton.onclick=()=>{if(leaveAllowed())onPanel('sharePanel');};listBar.className='action-row home-actions';const toolbar=add(home,'div');toolbar.className='home-toolbar home-section-heading home-list-heading';home.insertBefore(toolbar,filters);toolbar.append(heading,listBar);archiveBar.className='home-archive';archiveBar.hidden=true;sync.className='sync-strip';editor.className='trip-editor';detail.className='trip-detail';
 const syncText=add(sync,'small','서버 자료 확인 전');const syncRefresh=add(sync,'button','변경 내용 새로고침');syncRefresh.type='button';iconButton(syncRefresh,'refresh','변경 내용 새로고침');syncRefresh.hidden=true;
 let pendingLink=master&&validKakaoPlaceUrl(incomingPlace)?incomingPlace:'';
 const incoming=add(root,'div');incoming.className='incoming-place';incoming.hidden=!pendingLink;root.insertBefore(incoming,home);
 if(pendingLink){add(incoming,'strong','카카오맵 링크 · 미저장');add(incoming,'small','국내 여행을 선택하고 일정을 추가하세요.');const link=add(incoming,'a','받은 장소 확인');link.href=pendingLink;link.target='_blank';link.rel='noopener noreferrer';action(incoming,'받은 링크로 일정 추가',()=>{if(!active()||!loaded||loaded.trip.id!==selected||!master||mapProvider(loaded.trip.scope)!=='kakao'||loaded.trip.status==='여행완료'||loaded.trip.archived===true){status('수정 가능한 국내 여행을 먼저 선택하세요.');return;}if(changed||!leaveAllowed())return;const day=Number(dayFilter)||travelPresentation(loaded.trip,tripClock(loaded.trip,readPreferences())).day||1;
 scheduleEditor(null,{day,time:'',kakaoPlaceUrl:pendingLink});});action(incoming,'받은 링크 취소',clearLink);}
 function clearLink(){
  pendingLink='';incoming.replaceChildren();incoming.hidden=true;
 }
 function setFocus(on){if(!on){releaseWake();incoming.hidden=!pendingLink;}root.dataset.focused=String(on);home.hidden=on;detail.hidden=!on;back.hidden=!on;sync.hidden=!on;}setFocus(false);
 function endWatch(){stopClock();stopWatch?.();stopWatch=null;changed=false;syncRefresh.hidden=true;}
 // An expanded checklist can contain closed edit forms. Only their own disclosure is an editor.
 const hasEditor=()=>!!editor.querySelector('form')||
  [...detail.querySelectorAll('form:not(.guide-note-form)')].some(f=>f.closest('details')?.open)||
  !!detail.querySelector('[data-guide-dirty="true"],[data-guide-busy="true"],[data-accounting-dirty="true"],[data-accounting-busy="true"]');
 let saving=false;const writeBusy=()=>saving||!!detail.querySelector('[data-guide-busy="true"],[data-accounting-busy="true"]');
 const beforeUnload=e=>{if(active()&&(writeBusy()||hasEditor())){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',beforeUnload);
 function leaveAllowed(){if(writeBusy()){status('저장 중입니다. 저장 응답을 확인하세요.');return false;}return !hasEditor()||confirm('저장하지 않은 입력 내용을 잃을 수 있습니다. 이동할까요?');}
 function clearMemberView(){if(master||!active())return;refreshSeq++;homeSeq++;seq++;endWatch();selected='';lastEntered='';loaded=null;tripList=[];groups=[];roster=[];viewTab='dashboard';dayFilter='auto';ledgerTab='expenses';extrasTab='notices';editor.replaceChildren();detail.replaceChildren();briefing.replaceChildren();backTitle.textContent='';group.replaceChildren();group.hidden=true;onGroups(null);setFocus(false);renderCards();syncText.textContent='접근 권한 재확인 필요';status('접근 권한 또는 서버 연결이 변경되었습니다. 여행 목록을 다시 확인하세요.');}
 function recoverMemberAccess(){void offlinePrepare?.invalidate();clearMemberView();void refresh().catch(error);}
 function goHome(){if(!leaveAllowed())return;startupPending=false;submenuTarget='';fullTripList=false;filter.value='all';year.value='all';state.value='all';search.value='';endWatch();seq++;selected='';loaded=null;viewTab='dashboard';dayFilter='auto';ledgerTab='expenses';extrasTab='notices';editor.replaceChildren();detail.replaceChildren();setFocus(false);renderCards();renderBriefing().catch(error);status('여행 목록');const card=[...cards.querySelectorAll('[data-trip-id]')].find(c=>c.dataset.tripId===lastEntered);if(card&&card.closest('details')?.open)card.scrollIntoView({block:'nearest',behavior:'instant'});else root.scrollIntoView({block:'start',behavior:'instant'});}
 backButton.onclick=goHome;
 async function confirmRefresh(){if(writeBusy()){status('저장 중입니다. 저장 응답을 확인하세요.');return;}if(hasEditor()&&!confirm('입력 중인 내용이 저장되지 않을 수 있습니다. 새로고침할까요?'))return;await refresh();}
 syncRefresh.onclick=()=>confirmRefresh().catch(error);
 function markChanged(){changed=true;sync.hidden=false;syncText.textContent='서버에서 변경된 기록이 있습니다. 입력 중인 자료는 그대로 유지됩니다.';syncRefresh.hidden=false;}

 function action(p,label,fn){const b=add(p,'button',label);b.type='button';compactAction(b,label);b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){error(e)}finally{b.disabled=false;}};return b;}
 function mountPermanentDelete(parent,trip,{archived=false}={}){
  if(!master||typeof api.permanentDeleteCandidate!=='function')return;
  const erase=action(parent,'여행 영구 삭제',async()=>{
   if(!active()||(!archived&&selected!==trip.id))throw Error('삭제할 여행을 다시 확인하세요.');
   if(!navigator.onLine)throw Error('온라인 연결 후 다시 삭제하세요.');
   if(writeBusy()||hasEditor())throw Error('저장 중인 작업 또는 입력을 먼저 종료하세요.');
   saving=true;
   try{
    const result=await api.permanentDeleteCandidate(trip.id,
     ()=>confirm(trip.name+' 여행을 영구 삭제할까요?\n'+TRIP_DELETE_NOTICE),
     ()=>confirm('최종 확인: '+trip.name+' 및 연결 자료를 복구할 수 없게 삭제하시겠습니까?'));
    if(result?.cancelled)return;
    if(result?.cancelled!==false)throw Error('삭제 완료 확인 실패');
    if(active()){saving=false;if(selected===trip.id)goHome();await refresh();status('여행 영구 삭제 완료');}
   }finally{saving=false;}
  });erase.classList.add('danger');return erase;
 }

 function field(form,label,name,value='',choices=null,type='text',required=true){
  const l=add(form,'label',label);const el=node(choices?'select':'input');el.name=name;el.required=required;
  if(choices){for(const o of options(choices)){const a=node('option',o.label);a.value=o.value;el.append(a);}if(value!==''&&!Array.from(el.options).some(o=>o.value===String(value))){const a=node('option',String(value));a.value=value;el.append(a);}}
  else{el.type=type;if(type==='number')el.step='1';}
  el.value=String(value??'');l.append(el);return el;
 }
 function formFor(title,fields,submit,{next=null,bottom=false,independent=false}={}){
  if(writeBusy())return null;if(detail.querySelector('[data-accounting-dirty="true"]')){status('가계부 입력을 먼저 저장하거나 취소하세요.');return null;}if(detail.querySelector('[data-guide-dirty="true"]')){status('공용 메모를 먼저 저장하거나 취소하세요.');return null;}if(hasEditor()&&editor.querySelector('form')&&!confirm('현재 입력을 취소하고 다른 입력 화면을 열까요?'))return null;const priorY=window.scrollY,priorTrip=selected,priorView=viewTab;const returnPosition=()=>{if(active()&&selected===priorTrip&&viewTab===priorView)window.scrollTo({top:priorY,behavior:'instant'});};editor.replaceChildren();add(editor,'h3',title);const f=add(editor,'form');if(independent)f.classList.add('independent-trip-form');const controls=fields(f);const localStatus=add(f,'small');localStatus.className='editor-status';localStatus.setAttribute('role','status');const formActions=add(f,'div');formActions.className='editor-actions';if(bottom){f.classList.add('schedule-entry-form');formActions.classList.add('editor-actions-bottom');f.insertBefore(localStatus,formActions);}else{f.prepend(localStatus);f.prepend(formActions);}const save=add(formActions,'button','저장');save.type='submit';iconButton(save,'save','저장','저장');let nextSave=null;if(next){nextSave=add(formActions,'button','저장+다음');nextSave.type='submit';iconButton(nextSave,'saveNext','저장+다음','저장 후 다음');}
  const cancel=iconButton(action(formActions,'취소',()=>{if(!saving){editor.replaceChildren();returnPosition();}}),'close','취소','취소');if(bottom){const header=f.querySelector('.schedule-entry-header');if(header){const topActions=add(header,'div');topActions.className='schedule-header-actions';header.prepend(topActions);topActions.append(save);const cancelButton=formActions.querySelector('button[type=button]');if(cancelButton)topActions.append(cancelButton);}}
  f.onsubmit=async e=>{e.preventDefault();if(saving)return;saving=true;save.disabled=true;if(nextSave)nextSave.disabled=true;const continueAfter=!!nextSave&&e.submitter===nextSave;localStatus.textContent='서버 저장 중';try{const values=normalizeWonFields(f,Object.fromEntries(new FormData(f)));if(!active())return;if(changed)throw Error('서버 변경이 감지되었습니다. 입력 내용을 확인한 뒤 새로고침하고 다시 수정하세요.');const outcome=await submit(values,controls);if(!active())return;
   if(pendingLink&&values.kakaoPlaceUrl===pendingLink)clearLink();
   editor.replaceChildren();try{await refresh();}catch(err){if(active())status('서버 저장 완료 · 화면 갱신 실패: '+(err?.message??String(err))+' · 다시 저장하지 말고 새로고침하세요.');return;}if(active()){returnPosition();status('서버 저장 완료'+(outcome?.notice?' · '+outcome.notice:''));if(continueAfter&&selected===priorTrip&&loaded?.trip.id===priorTrip){saving=false;next(values);}}}catch(err){if(active()&&localStatus.isConnected)localStatus.textContent=err?.message??String(err);error(err)}finally{saving=false;save.disabled=false;if(nextSave)nextSave.disabled=false;}};
  editor.scrollIntoView({block:'start',behavior:'instant'});return controls;
 }
 function tripEditor(t){
  const x=t??{groupId:groups[0]?.id,name:'',region:'',scope:'domestic',start:'',end:'',people:1,status:'계획중'};
  formFor(t?'여행 수정':'여행 등록',f=>{const header=add(f,'div');header.className='trip-input-header';const groupStatus=add(header,'div');groupStatus.className='trip-input-group-status';const g=field(groupStatus,'소속 그룹','groupId',x.groupId,groups.map(g=>({value:g.id,label:g.name})));if(t){g.disabled=true;field(groupStatus,'상태','status',displayStatus(x),[{value:'계획중',label:'계획중'},{value:'여행중',label:'여행중'},{value:'완료 대기중',label:'여행끝'}]);}else{const initialStatus=add(groupStatus,'input');initialStatus.type='hidden';initialStatus.name='status';initialStatus.value='계획중';}
   const titlePeople=add(header,'div');titlePeople.className='trip-input-title-people';field(titlePeople,'여행 제목','name',x.name);field(titlePeople,'인원','people',x.people,null,'number');const initialScope=['domestic','kr'].includes(x.scope)?'domestic':'overseas';const scope=field(header,'국내·해외','scope',initialScope,[{value:'domestic',label:'국내 여행'},{value:'overseas',label:'해외 여행'}]);const region=field(f,'지역 분류','region','',[{value:'',label:'지역 선택'}],'text',false);function fillRegions(preserve){region.replaceChildren();const blank=add(region,'option','지역 선택 (자체 검색 분류)');blank.value='';for(const value of regionOptions(scope.value)){const o=add(region,'option',displayRegion(value));o.value=value;}if(preserve&&x.region&&!regionOptions(scope.value).includes(x.region)){const o=add(region,'option',x.region+' (기존 입력값)');o.value=x.region;}region.value=preserve?x.region||'':'';}fillRegions(true);const more=add(f,'details');more.className='trip-list-metadata';add(more,'summary','목록 표시용 지역 보충 (선택)');const country=field(more,'국가','country',x.country,null,'text',false);const area=field(more,'세부 여행지','area',x.area,null,'text',false);more.open=!!(x.country||x.area);const syncScopeFields=()=>{country.parentElement.hidden=scope.value==='domestic';};syncScopeFields();scope.addEventListener('change',syncScopeFields);let priorScope=scope.value;scope.onchange=()=>{if((country.value||area.value)&&!confirm('국내·해외 분류를 변경합니다. 국가·세부 여행지 입력값을 유지할까요? 취소하면 분류를 변경하지 않습니다.')){scope.value=priorScope;return;}priorScope=scope.value;fillRegions(scope.value===initialScope&&!!t);};const dates=add(f,'div');dates.className='input-grid';const startDate=field(dates,'출발일','start',x.start,null,'date'),endDate=field(dates,'종료일','end',x.end,null,'date');const duration=add(f,'small');duration.className='trip-input-duration';const syncDates=()=>{endDate.min=startDate.value;endDate.disabled=!startDate.value;if(!startDate.value||endDate.value&&endDate.value<startDate.value)endDate.value='';const n=startDate.value&&endDate.value?daysBetween(startDate.value,endDate.value)+1:0;duration.textContent=n>1?(n-1)+'박 '+n+'일':n===1?'당일 여행':'여행 기간 미정';};startDate.addEventListener('input',syncDates);endDate.addEventListener('input',syncDates);syncDates();
   const controller=mountRouteEditor(f,{trip:t,scope,...(store.getSegmentServices?{loadServices:(old,plan)=>store.getSegmentServices(old,plan)}:{}),...(store.getWaypointEditor?{loadWaypoints:(old,plan)=>store.getWaypointEditor(old,plan)}:{}),load:async old=>{
    const latest=await store.getTripAccess(old.id);
    if(!controller.initialized&&latest.routeWrite!==old.routeWrite)throw Error('최신 여행을 다시 열어 주세요.');
    controller.initialized=true;return store.getRoute(latest);
   }});
   if(!t){const routeEditor=f.querySelector('.route-editor');const scopeLabel=scope.parentElement;f.insertBefore(scopeLabel,header);f.insertBefore(region.parentElement,header);if(routeEditor){routeEditor.open=true;f.insertBefore(routeEditor,header);f.insertBefore(more,routeEditor.nextSibling);}f.insertBefore(dates,header);f.insertBefore(duration,header);}
   add(f,'small','③ 상세 일정은 여행을 저장한 뒤 추가할 수 있습니다.');
   return controller;
  },
   async(v,controller)=>{const plan=controller.value(v),services=controller.serviceValue(v,plan),waypoints=controller.waypointValue(v,plan);
   if(t)await store.updateTrip(t.id,{...v,plan,...(store.getSegmentServices?{services}:{}),...(store.getWaypointEditor?{waypoints}:{}),groupId:t.groupId},t);else{selected=await store.createTrip({...v,plan,...(store.getSegmentServices?{services}:{}),...(store.getWaypointEditor?{waypoints}:{})});filter.value='all';year.value='all';state.value='all';group.value='all';search.value='';}},{independent:true});
 }
 async function archiveSchedule(t,s){if(changed)throw Error('변경 내용을 먼저 갱신하세요.');if(s.timeFixed||s.done)throw Error('시간 고정 또는 방문 완료를 먼저 해제하세요.');if(!confirm('일정을 보관할까요? 연결 지출·메뉴·사진 원본은 보존됩니다. 공개 자료는 별도로 갱신해야 합니다.'))return;await store.archiveRecord(t,s.id,'schedules',true,loaded.trip);await select(t);}
 function scheduleEditor(s,seed={}){
  const t=loaded.trip.id,guarded=Number.isSafeInteger(loaded.trip.scheduleRevision),x=s??{day:seed.day??1,time:seed.time??'09:00',place:'',category:'기타',budgetCategory:'기타비용',budget:0,...(seed.copy??{}),...(validKakaoPlaceUrl(seed.kakaoPlaceUrl)?{kakaoPlaceUrl:seed.kakaoPlaceUrl}:{})};
  return formFor(s?'일정 수정':seed.copy?'일정 복사 · 새 일정':'일정 추가',f=>{const timing=add(f,'div');timing.className='input-grid schedule-entry-timing';const dayInput=field(timing,'일차','day',x.day,null,'number');dayInput.min='1';dayInput.max=String(Math.min(366,Math.max(1,daysBetween(loaded.trip.start,loaded.trip.end)+1)));if(s&&x.day>Number(dayInput.max))dayInput.max=String(x.day);const timeInput=field(timing,'시간 · 비우면 미정','time',x.time,null,'time',false);if(s?.timeFixed===true||s?.done===true){dayInput.readOnly=true;timeInput.readOnly=true;add(f,'small',s.done?'방문 완료를 취소한 뒤 일차와 시간을 변경하세요.':'고정된 시각입니다. 시간을 변경하려면 먼저 시간 고정을 해제하여 저장하세요.');}
   mountDayPicker(dayInput,loaded.trip.start);
   const dateSummary=add(timing,'small');dateSummary.className='schedule-entry-date-summary';const updateDateSummary=()=>{const n=Number(dayInput.value);dateSummary.textContent=Number.isInteger(n)&&n>=1&&n<=Number(dayInput.max)?tripDay(loaded.trip.start,n):'날짜 확인';};dayInput.addEventListener('input',updateDateSummary);dayInput.addEventListener('change',updateDateSummary);updateDateSummary();
   const routeChoice=mountScheduleLink(f,{...loaded,day:dayInput,time:timeInput,source:x,isEdit:!!s});
   const place=field(f,'일정 제목 · 장소','place',x.place);
   place.placeholder='예) 제주공항 도착';place.maxLength=160;
   if(seed.kakaoPlaceUrl)add(f,'small','받은 링크 연결 중 · 제목은 직접 입력하세요. 주소·좌표는 자동으로 가져오지 않습니다.');
   const category=field(f,'일정 분류','category',x.category||'기타',SCHEDULE_CATEGORIES);const cost=add(f,'div');cost.className='input-grid';const budgetCategory=field(cost,'가계부 분류','budgetCategory',x.budgetCategory,CATEGORIES);const budget=field(cost,'예상 예산(원)','budget',x.budget,null,'text');mountWonInput(budget);const schedulePicker=mountCategoryPicker(category,'schedule','일정 분류'),budgetPicker=mountCategoryPicker(budgetCategory,'ledger','가계부 분류');let manualSchedule=!!s||!!seed.copy,manualBudget=!!s||!!seed.copy,selectedMetadata=null,metadataName='',lodging=null;const explain=mountContextPopup(f,{title:'분류 도움말',icon:'help'}).body;const hint=add(explain,'small',s?'기존 분류 유지 · 자동 분류 버튼으로 다시 추천할 수 있습니다.':'장소명을 입력하면 분류를 추천합니다. 직접 선택할 수도 있습니다.');hint.className='category-hint';hint.setAttribute('role','status');function suggest(){const result=classifyPlace(place.value,metadataName===place.value?selectedMetadata:null);if(!manualSchedule)category.value=result?.category??'기타';if(!manualBudget)budgetCategory.value=suggestedBudget[category.value]??'기타비용';schedulePicker.refresh();budgetPicker.refresh();const source=result?.source==='kakao'?'카카오맵 분류':result?'장소명 추정':'분류 정보 부족';hint.textContent=source+' · '+(manualSchedule||manualBudget?'직접 지정한 분류 유지':'일정 '+category.value+' / 가계부 '+budgetCategory.value)+(result?'':' · 필요하면 직접 선택하세요.');lodging?.refresh();}place.addEventListener('input',()=>{selectedMetadata=null;metadataName='';suggest();});category.onchange=()=>{manualSchedule=true;if(!manualBudget)budgetCategory.value=suggestedBudget[category.value]??'기타비용';hint.textContent='직접 지정한 일정 분류 유지';schedulePicker.refresh();budgetPicker.refresh();lodging?.refresh();};budgetCategory.onchange=()=>{manualBudget=true;hint.textContent='직접 지정한 가계부 분류 유지';};action(explain,'자동 분류 다시 적용',()=>{manualSchedule=false;manualBudget=false;suggest();});if(mapProvider(loaded.trip.scope)==='kakao')mountKakaoPicker(f,{active:()=>active()&&f.isConnected,trip:routeChoice.context,onPlaceSelected:p=>{selectedMetadata=p;metadataName=place.value;suggest();}});else mountExternalPlaceSearch(f,loaded.trip.scope,routeChoice.context,{onUseName:name=>{
    if(name!==place.value&&place.value.trim()&&!confirm('현재 일정 제목을 입력한 장소명으로 바꿀까요?'))return false;
    const related=['address','phone','lat','lng','kakaoPlaceUrl'].map(k=>f.elements.namedItem(k)).filter(Boolean);
    if(name!==place.value&&related.some(e=>e.value.trim())){
     if(!confirm('장소 변경 시 기존 주소·전화·좌표·지도 링크를 비울까요? 취소하면 변경하지 않습니다.'))return false;
     for(const el of related)el.value='';
    }
    place.value=name;place.dispatchEvent(new Event('input',{bubbles:true}));return true;
   }});const picker=f.lastElementChild;f.insertBefore(picker,place.parentElement);lodging=mountLodgingPlan(f,{category,place,day:dayInput,time:timeInput,maxDay:Number(dayInput.max),start:loaded.trip.start,enabled:!s&&!seed.copy});lodging.refresh();if(guarded){const planning=add(f,'div');planning.className='input-grid';const stay=field(planning,'체류시간 (분)','durationMinutes',x.durationMinutes,null,'number',false);stay.min='0';stay.max='1440';const endPreview=add(planning,'small');endPreview.className='schedule-end-preview';const updateEnd=()=>{endPreview.textContent=scheduleEndPreview(timeInput.value,stay.value);};for(const el of [stay,timeInput]){el.addEventListener('input',updateEnd);el.addEventListener('change',updateEnd);}updateEnd();const presets=add(planning,'div');presets.className='action-row duration-presets';for(const n of [15,30,60,90,120])action(presets,n+'분',()=>{stay.value=String(n);stay.dispatchEvent(new Event('input',{bubbles:true}));});for(const delta of [-15,15])action(presets,(delta>0?'+':'')+delta+'분',()=>{const n=Number(stay.value);if(!Number.isFinite(n))return;stay.value=String(Math.max(0,Math.min(1440,n+delta)));stay.dispatchEvent(new Event('input',{bubbles:true}));});const buffer=field(planning,'여유시간 (분)','bufferMinutes',x.bufferMinutes,null,'number',false);buffer.min='0';buffer.max='1440';field(f,'시간 고정','timeFixed',x.timeFixed===true?'yes':'no',[{value:'no',label:'변경 가능'},{value:'yes',label:'시간 고정'}]);action(f,'체류시간 추천',()=>{const v=recommendedStay({place:place.value,category:category.value});if(v===null){status('추천 체류시간이 없습니다. 직접 입력하세요.');return;}stay.value=String(v);updateEnd();});}const modeBar=add(f,'div');modeBar.className='action-row schedule-detail-mode';timing.after(modeBar);const entryHeader=add(f,'div');entryHeader.className='schedule-entry-header';f.prepend(entryHeader);const routeLink=f.querySelector('.route-link');if(routeLink){const routeLabel=routeLink.querySelector('label');if(routeLabel)entryHeader.append(routeLabel);}entryHeader.append(timing,modeBar);const placeMore=add(f,'details');add(placeMore,'summary','장소 상세 · 주소·전화·메모');field(placeMore,'여행 상황','guideStage',x.guideStage??'',[{value:'',label:'자동 분류'},...Object.entries(GUIDES).map(([value,g])=>({value,label:g.title}))],'text',false);if(mapProvider(loaded.trip.scope)==='kakao'||Object.hasOwn(x,'kakaoPlaceUrl')){const url=field(placeMore,'카카오맵 장소 링크 (선택)','kakaoPlaceUrl',x.kakaoPlaceUrl??'',null,'url',false);url.maxLength=256;}field(placeMore,'주소','address',x.address,null,'text',false);field(placeMore,'장소 대표전화 (개인번호 제외)','phone',x.phone,null,'text',false);field(placeMore,'메모(장소 및 일정)','memo',x.memo,null,'text',false);if(s&&api.media){add(placeMore,'small','기존 일정 사진은 별도 저장됩니다. 일정 자체를 취소해도 저장된 사진은 유지됩니다.');mountMedia({root:placeMore,api,tripId:t,key:s.id,writable:master,error,active:()=>active()&&selected===t&&f.isConnected});}else add(placeMore,'small','새 일정은 먼저 저장한 뒤 사진을 등록할 수 있습니다.');const reuse=add(picker,'details');add(reuse,'summary','기존 등록 장소 재사용');const reuseSelect=add(reuse,'select');reuseSelect.setAttribute('aria-label','기존 등록 장소');const emptyReuse=add(reuseSelect,'option','장소 선택');emptyReuse.value='';const reusable=(loaded.schedules??[]).filter(r=>r.id!==s?.id&&!r.archived&&r.place);for(const r of reusable){const o=add(reuseSelect,'option',[r.place,r.address].filter(Boolean).join(' · '));o.value=r.id;}action(reuse,'선택 장소 사용',()=>{const r=reusable.find(row=>row.id===reuseSelect.value);if(!r)return;const keys=['place','address','phone','lat','lng','kakaoPlaceUrl'];const fields=keys.map(k=>[k,f.elements.namedItem(k)]).filter(([,el])=>el);if(fields.some(([k,el])=>el.value.trim()&&el.value!==String(r[k]??''))&&!confirm('기존 장소 정보만 교체할까요? 일정 날짜·시간·예산은 유지합니다.'))return;for(const [k,el] of fields)el.value=String(r[k]??'');place.dispatchEvent(new Event('input',{bubbles:true}));status('기존 장소 정보 적용 · 날짜·시간·예산 유지');});add(reuse,'small','현재 여행에 등록한 장소만 재사용합니다. 인터넷 검색 없이 입력할 수 있습니다.');const expenseMore=add(f,'details');add(expenseMore,'summary','지출 메모 (선택)');field(expenseMore,'메모(지출내역)','expenseMemo',x.expenseMemo,null,'text',false);const more=add(f,'details');add(more,'summary','좌표 직접 입력 (선택)');field(more,'위도','lat',x.lat,null,'text',false);field(more,'경도','lng',x.lng,null,'text',false);const leg=add(f,'details');add(leg,'summary','다음 일정까지 이동거리·시간 (선택)');const km=field(leg,'거리(km) · 비우면 자동','manualKm',x.manualKm,null,'number',false);km.step='0.1';km.min='0';km.max='40075';const mins=field(leg,'시간(분) · 비우면 자동','manualMins',x.manualMins,null,'number',false);mins.step='1';mins.min='0';mins.max='10080';add(leg,'small','자동값은 좌표 기반 추정치이며 실제 도로 길찾기가 아닙니다.');const alt=add(f,'details');add(alt,'summary','대안 후보 장소 (최대 3개)');const list=add(alt,'div');const fields=[];const rows=()=>fields.filter(r=>r.box.isConnected);const append=a=>{if(rows().length>=MAX_ALTERNATIVES){status('대안 장소는 최대 3개입니다.');return;}const box=add(list,'article');const row={box,controls:{}};for(const [key,label,type] of [['name','장소명','text'],['budget','예산(원)','number'],['address','주소','text'],['phone','전화','text'],['memo','메모','text'],['lat','위도','text'],['lng','경도','text']]){const control=field(box,label,'',a[key]??(key==='budget'?0:''),null,type,key==='name');if(key==='budget')mountWonInput(control);row.controls[key]=control;}action(box,'대안 삭제',()=>box.remove());fields.push(row);};for(const a of x.alternatives??[])append(a);action(alt,'대안 추가',()=>append({}));const optionalSections=[placeMore,expenseMore,more,leg,alt,reuse];const simple=action(modeBar,'간편 입력',()=>{for(const section of optionalSections)section.open=false;simple.setAttribute('aria-pressed','true');expanded.setAttribute('aria-pressed','false');});const expanded=action(modeBar,'상세 입력',()=>{for(const section of optionalSections)section.open=true;simple.setAttribute('aria-pressed','false');expanded.setAttribute('aria-pressed','true');});simple.setAttribute('aria-pressed','true');expanded.setAttribute('aria-pressed','false');return {routeChoice,lodging,operationId:!s&&!seed.copy?crypto.randomUUID():null,alternatives:()=>rows().map(r=>alternativeData(Object.fromEntries(Object.entries(r.controls).map(([k,v])=>[k,k==='budget'?String(readWon(v,{blank:0})):v.value]))))};},
   async(v,c)=>{const input={...v,...c.routeChoice.fields(v),...(guarded?{timeFixed:v.timeFixed==='yes'}:{}),done:!!s&&x.done===true,alternatives:c.alternatives()};if((s?.done||s?.timeFixed)&&(Number(v.day)!==s.day||v.time!==(s.time??'')))throw Error('고정 또는 방문 완료 일정을 먼저 해제하세요.');
   const opts=c.lodging.options();if(!opts)return store.saveSchedule(t,input,s?.id??null,loaded.trip);if(input.arrival)throw Error('숙박 자동 등록과 이동 도착지는 별도 일정으로 입력하세요.');const planned=lodgingPlan(input,opts);const first=planned[0];if(loaded.schedules.some(r=>r.day===first.day&&r.place===first.place))throw Error('같은 숙소 체크인 일정이 이미 있습니다. 기존 일정을 먼저 확인하세요.');if(loaded.plan)for(const row of planned)assertLink(row,loaded.plan,loaded.trip);
   await store.saveLodgingSchedules(t,input,opts,c.operationId,loaded.trip);return {notice:planned.length+'개 숙박 일정 등록'};},{bottom:true,next:s?null:v=>{const fallback={day:Number(v.day),time:''};const maxDay=Math.min(366,Math.max(1,daysBetween(loaded.trip.start,loaded.trip.end)+1));scheduleEditor(null,safeNextSchedule(v,maxDay,loaded.trip,loaded.plan));}});
 }
 function expenseEditor(e,preferred=null,serviceSeed=null){
  const operationId=serviceSeed?'segpay-'+crypto.randomUUID():null;
  const t=loaded.trip.id,schedules=(loaded.plan?localRows(loaded.trip,loaded.plan,loaded.schedules):loaded.schedules).filter(s=>(master||s.budget>=1)&&(!serviceSeed||s.visitId===serviceSeed.segmentId));
  const local=loaded.plan?.destinations.find(d=>d.id===(preferred?.destinationId??loaded.plan?.visits.find(v=>v.id===serviceSeed?.segmentId)?.destinationId));
  const clock=tripClock(loaded.plan?{...loaded.trip,localZone:local?.zone??zoneAt(loaded.plan,schedules)}:loaded.trip,readPreferences());const suggestions=!e&&!preferred?nearbySchedules(loaded.trip,schedules,clock):[];const newFields={spentDate:clock.date,spentTime:clock.time},stage=clock.date<loaded.trip.start?'여행전':clock.date>loaded.trip.end?'여행후':'여행중';const x=e??{...(preferred?expenseSeed(preferred):{scheduleId:'',cat:serviceSeed?.category??'식당',place:'',amount:0,memo:''}),stage,...newFields};
  formFor(e?'지출 수정':'지출 입력',f=>{
   if(!e){add(f,'small',api.accounting?'기존 여행 지출 기록 · 공동정산 분류 및 나만의 가계부는 별도 메뉴에서 확인하세요.':'금액과 연결 일정을 확인하고 저장하세요.');add(f,'small','지출 날짜·시각 기본값: '+clock.label);}
   if(serviceSeed)add(f,'small','예약·서비스 연결 실제 지출 · 예약금액은 자동 입력하지 않습니다. 기존 지출이 있다면 신규 저장 대신 연결하세요.');
   field(f,'지출 시기','stage',x.stage,['여행전','여행중','여행후']);
   const linked=field(f,'연결 일정','scheduleId',x.scheduleId,[{value:'',label:master?'연결 없음':'일정 선택'},...schedules.map(s=>({value:s.id,label:s.day+'일차 '+s.time+' '+s.place}))], 'text',!master);
   const paymentDestination=()=>loaded.plan?.destinations.find(d=>d.id===(e?.destinationId??schedules.find(s=>s.id===linked.value)?.destinationId??local?.id));
   const hint=add(f,'small');let suggestFx=null;
   function showCurrency(){
    const d=paymentDestination();suggestFx?.(d?.currency);hint.textContent=d?routeLabel(d)+' · '+(d.currency||'통화 미정')+' · 실제 결제 통화는 직접 선택할 수 있습니다.':'';
   }
   linked.addEventListener('change',showCurrency);
   const cat=field(f,'분류','cat',x.cat,CATEGORIES),place=field(f,'장소','place',x.place);const catPicker=mountCategoryPicker(cat,'ledger','가계부 분류');
   function apply(){showCurrency();const s=schedules.find(s=>s.id===linked.value);if(s){if(!Array.from(cat.options).some(o=>o.value===s.budgetCategory)){const o=node('option',s.budgetCategory);o.value=s.budgetCategory;cat.append(o);}cat.value=s.budgetCategory;place.value=s.place;}else if(!master){cat.value='';place.value='';}catPicker.refresh();}
   if(suggestions.length){const near=add(f,'div');near.className='nearby-schedules';add(near,'small','현재 시각 주변 일정 · 선택하면 장소·분류 입력');for(const s of suggestions)action(near,s.day+'일차 '+s.time+' '+s.place,()=>{linked.value=s.id;apply();});}linked.onchange=apply;if(e&&!master)linked.disabled=true;if(!master)cat.disabled=true;
   if(!e&&preferred){linked.value=preferred.id;apply();}else if(!e&&!master&&schedules.length){linked.value=(suggestions[0]??schedules[0]).id;apply();}
   showCurrency();const amount=field(f,'금액(원)','amount',x.amount,null,'text');mountWonInput(amount);if(!e){amount.value='';const quick=add(f,'div');quick.className='action-row';for(const n of [1000,5000,10000])action(quick,'+'+n.toLocaleString('ko-KR'),()=>{if(amount.readOnly||amount.disabled)return;const v=readWon(amount,{blank:0});if(v+n<=1e12)setWon(amount,v+n);else throw Error('금액 범위를 확인하세요.');});}const fx=mapProvider(loaded.trip.scope)==='google'||x.fx?mountExpenseFx(f,{trip:loaded.trip,suggested:paymentDestination()?.currency,existing:e,amountField:amount,defaults:rateDefaults,mode:readPreferences().fx,active:()=>active()&&f.isConnected}):null;const dateDetails=add(f,'details');const dateSummary=add(dateDetails,'summary');const actual=add(dateDetails,'div');actual.className='input-grid';const dateInput=field(actual,'실제 지출일 (선택)','spentDate',x.spentDate??'',null,'date',false),timeInput=field(actual,'실제 지출시간 (선택)','spentTime',x.spentTime??'',null,'time',false);const showDate=()=>dateSummary.textContent='실제 지출 '+(dateInput.value||'날짜 미정')+' · '+(timeInput.value||'시간 미정')+' (변경)';dateInput.oninput=showDate;timeInput.oninput=showDate;showDate();const memo=add(f,'details');add(memo,'summary','지출 메모 (선택)');field(memo,'지출 메모','memo',x.memo,null,'text',false);const more=add(f,'details');add(more,'summary','실제 지출 장소·결제자 정보 (선택)');field(more,'결제자 (기록용)','payer',x.payer??'',null,'text',false);add(more,'small','결제자 이름은 정산 참고용이며 로그인한 작성자 또는 자료 접근권한을 바꾸지 않습니다.');field(more,'주소','address',x.address??'',null,'text',false);field(more,'장소 대표전화 (개인번호 제외)','phone',x.phone??'',null,'text',false);field(more,'위도','lat',x.lat??'',null,'text',false);field(more,'경도','lng',x.lng??'',null,'text',false);action(more,'연결 일정의 장소 정보 가져오기',()=>{const row=schedules.find(s=>s.id===linked.value);if(!row){status('연결 일정을 먼저 선택하세요.');return;}for(const k of ['address','phone','lat','lng'])f.elements.namedItem(k).value=String(row[k]??'');});if(mapProvider(loaded.trip.scope)==='kakao'){const before=f.children.length;mountKakaoPicker(f,{trip:loaded.trip,active:()=>active()&&f.isConnected&&more.open});if(f.children.length>before){const picker=f.lastElementChild;picker.open=false;more.append(picker);}}else more.append(mountExternalPlaceSearch(f,loaded.trip.scope,loaded.trip));suggestFx=fx?.suggest;return {linked,cat,fx};
  },async(v,c)=>{const val=c.fx?.prepare();
   const tr=loaded.trip,link=e??schedules.find(s=>s.id===c.linked.value);
   const binding=tr.route?{routeRevision:tr.route.revision,recordRevision:(e?.recordRevision??0)+1,destinationId:link?.destinationId??null,visitId:link?.visitId??null}:{};
   const input={...v,...binding,scheduleId:c.linked.value,cat:c.cat.value,...(val?{amount:val.amount,fx:val.fx}:{})};if(serviceSeed){if(!confirm('실제 결제 사실을 확인했으며 기존 지출과 중복되지 않습니까? 새 지출 1건을 등록합니다.'))throw Error('실제 지출 등록을 취소했습니다.');await store.saveSegmentExpense(t,serviceSeed.id,input,operationId,tr);}else await store.saveExpense(t,input,e?.id??null);if(active()&&val&&!await c.fx.afterSave(val))return {notice:'이후 환율은 현재 로그인에서만 유지됩니다. 기기 저장을 확인하세요.'};},{next:e||serviceSeed?null:v=>expenseEditor(null,loaded.schedules.find(s=>s.id===v.scheduleId&&(master||s.budget>=1))??null)});
 }
 async function commitStayLink(trip,stayId,direction){
  if(!active()||selected!==trip.id||changed||writeBusy()||hasEditor())throw Error('열린 입력을 저장하거나 최신 여행을 다시 조회하세요.');
  if(!confirm(direction==='out'?'저장된 숙박 날짜·시간으로 체크인·체크아웃 일정을 생성하거나 갱신할까요? 기존 금액·메모는 변경하지 않습니다.':'저장된 체크인·체크아웃 일정의 날짜·시간을 숙박 정보에 반영할까요?'))return;
  saving=true;
  try{const n=direction==='out'?await store.syncStaySchedules(trip.id,stayId,trip):await store.syncStayFromSchedules(trip.id,stayId,trip);await refresh();status(n?'숙박 연결 저장 완료':'이미 일치합니다. 변경 없음');}finally{saving=false;}
 }
 function mountStayLinks(root,trip){
  if(!master||trip.status==='여행완료'||!store.syncStaySchedules||!store.syncStayFromSchedules||!store.getSegmentServices)return;
  const panel=add(root,'details');panel.className='stay-link-panel';add(panel,'summary','숙박 ↔ 세부 일정 연결');
  const body=add(panel,'div');add(body,'small','저장한 숙박과 일정을 선택적으로 연결합니다. 예약 정보·가계부는 변경하지 않습니다.');
  action(body,'숙박 연결 조회',async()=>{
   const rows=await store.getSegmentServices(trip,loaded.plan);
   if(!active()||selected!==trip.id||!body.isConnected)return;
   const {stayScheduleIds}=await import('./segment-stay-link.mjs');
   body.replaceChildren();
   const stays=rows.filter(r=>r.kind==='stay'&&!r.archived);
   if(!stays.length)add(body,'small','등록된 숙박이 없습니다.');
   for(const r of stays){
    const box=add(body,'article');add(box,'strong',r.name||'숙소명 미정');add(box,'p',r.checkin+' '+(r.checkinTime||'시간 미정')+' ~ '+r.checkout+' '+(r.checkoutTime||'시간 미정'));
    let ids;try{ids=stayScheduleIds(r);}catch(e){add(box,'small',e.message);continue;}
    const linked=ids.map(k=>loaded.schedules.find(s=>s.id===k));
    for(const [i,s] of linked.entries())if(s){add(box,'small',(i?'체크아웃 ':'체크인 ')+s.day+'일차 '+(s.time||'시간 미정'));action(box,(i?'체크아웃':'체크인')+' 일정 열기',()=>focusSchedule(trip,s));}
    if(!linked.some(Boolean))add(box,'small','연결 일정 미등록');
    action(box,'숙박 → 체크인·체크아웃',()=>commitStayLink(trip,r.id,'out'));
    if(linked.every(Boolean))action(box,'세부 일정 → 숙박 날짜·시간',()=>commitStayLink(trip,r.id,'in'));
   }
  });
 }
 function mountSegmentExpenseLinks(root,trip){
  if(!master||trip.status==='여행완료'||!store.getSegmentExpenseLinks||!store.linkSegmentExpense||!store.saveSegmentExpense)return;
  const panel=add(root,'details');panel.className='segment-expense-panel';add(panel,'summary','예약·서비스 실제 지출 연결');
  const body=add(panel,'div');
  action(body,'실제 지출 연결 조회',async()=>{
   const [services,links]=await Promise.all([store.getSegmentServices(trip,loaded.plan),store.getSegmentExpenseLinks(trip.id,trip)]);
   if(!active()||selected!==trip.id||!body.isConnected)return;
   const {expenseTarget,expenseCategory}=await import('./segment-expense-links.mjs');
   body.replaceChildren();add(body,'small','입력 예약금액과 실제 지출은 별도입니다. 공동정산 분류는 기존 가계부 메뉴에서 확인합니다. 환불·취소 상태는 실제 원본 경비를 자동 차감하지 않습니다.');
   const commit=async(fn,question)=>{
    if(!active()||selected!==trip.id||changed||writeBusy()||hasEditor())throw Error('최신 여행을 확인하고 열린 입력을 저장하세요.');
    if(!confirm(question))return;saving=true;try{await fn();await refresh();status('지출 연결 저장 완료');}finally{saving=false;}
   };
   const targets=new Map();
   for(const s of services.filter(s=>!s.archived)){try{const r=expenseTarget(services,s.id);targets.set(r.id,r);}catch{/* included transport cost or invalid link: no separate payment action */}}
   // Historical links remain visible even when a service was archived or later linked to a reservation.
   for(const l of links){const r=services.find(s=>s.id===l.serviceId);if(r&&!targets.has(r.id))targets.set(r.id,r);}
   for(const r of targets.values()){
    const box=add(body,'article'),title=r.kind==='reservation'?'예약':r.kind==='stay'?'숙박':'교통';
    add(box,'strong',title+' · '+(r.name||r.vendor||r.type));
    if(r.amount!=null)add(box,'small','입력 금액 '+r.amount.toLocaleString('ko-KR')+' '+r.currency+' (지출 합계 제외)');
    if(r.kind==='reservation')add(box,'small','결제 상태 '+({unpaid:'미결제',partial:'일부 결제',paid:'완료',refunded:'환불'}[r.payment]??'미정'));
    const own=links.filter(l=>l.serviceId===r.id);
    const activeOwn=own.filter(l=>!l.expense.archived);add(box,'p','연결된 실제 지출 '+activeOwn.length+'건 · '+activeOwn.reduce((n,l)=>n+l.expense.amount,0).toLocaleString('ko-KR')+'원 (원본 합계)');
    for(const l of own){const e=l.expense;
     add(box,'small',[e.place,e.spentDate,e.amount.toLocaleString('ko-KR')+'원',e.archived?'보관':'',e.fx?.payment?('원래 금액 '+foreignDisplay(e.fx.payment)+' · '+formatAppliedRate(e.fx.payment)):''].filter(Boolean).join(' · '));
     if(store.unlinkSegmentExpense)action(box,'연결만 해제',()=>commit(()=>store.unlinkSegmentExpense(trip.id,l.id,r.id,trip),'연결만 해제할까요? 실제 지출은 삭제하지 않습니다.'));
    }
    let current;try{current=expenseTarget(services,r.id);}catch{continue;}if(current.id!==r.id)continue;
    const candidates=loaded.expenses.filter(e=>!links.some(l=>l.id===e.id)&&(!e.visitId||e.visitId===r.segmentId));
    if(candidates.length){const sel=add(box,'select');sel.setAttribute('aria-label','기존 실제 지출 선택');add(sel,'option','기존 지출 선택').value='';for(const e of candidates)add(sel,'option',e.place+' · '+e.amount.toLocaleString('ko-KR')+'원 · '+(e.spentDate||'날짜 미정')).value=e.id;
     action(box,'기존 지출 연결',()=>{if(!sel.value)throw Error('기존 지출을 선택하세요.');return commit(()=>store.linkSegmentExpense(trip.id,r.id,sel.value,trip),'기존 지출을 이 예약·서비스에 연결할까요? 금액은 복제하지 않습니다.');});}
    action(box,'신규 실제 지출 입력',()=>expenseEditor(null,null,{id:r.id,segmentId:r.segmentId,category:expenseCategory(r)}));
   }
   if(!targets.size)add(body,'small','연결 가능한 예약·교통·숙박 정보가 없습니다.');
  });
 }
 function render(){
  backButton.onclick=goHome;backButton.hidden=false;settingsButton.hidden=false;shareButton.hidden=!master;
  stopClock();releaseWake();detail.replaceChildren();if(!loaded)return;const {expenses}=loaded,prefs=readPreferences();
  const schedules=loaded.plan?localRows(loaded.trip,loaded.plan,loaded.schedules):loaded.schedules;
  const trip=loaded.plan?{...loaded.trip}:loaded.trip;
  if(loaded.plan)Object.defineProperty(trip,'localZone',{get:()=>zoneAt(loaded.plan,schedules)});
  const initialClock=tripClock(trip,prefs),presentation=travelPresentation(trip,initialClock);
  if(displayDate!==initialClock.date||entryPreference!==prefs.entryDay)dayFilter='auto';
  displayDate=initialClock.date;entryPreference=prefs.entryDay;
  incoming.hidden=!pendingLink||presentation.tone==='complete'||mapProvider(trip.scope)!=='kakao';
  const facts=phaseFacts(loaded),sum=totals(schedules,expenses);
  const registration=(present,known=false)=>present?'등록됨':known===true?'미등록':'확인 불가';
  const registrationTrip=trip.id,registrationSnapshot=loaded,registrationStamp=++registrationSeq;
  const registrationCurrent=()=>active()&&selected===registrationTrip&&loaded===registrationSnapshot&&registrationStamp===registrationSeq;
  const updateRegistration=(label,value)=>{if(!registrationCurrent())return;const nav=detail.querySelector('.dashboard-menu,.completed-dashboard-menu');const b=nav&&[...nav.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')===label);if(b)decorateDashboardButton(b,label,value);};
  // Use the exact same eligible rows as the displayed order and travel-record menus.
  const recordRows=[...schedules,...(master&&trip.status==='여행완료'?(loaded.archivedSchedules??[]):[])];
  const orderEligible=x=>['식당','카페/간식'].includes(x.budgetCategory);
  const orderCandidates=recordRows.filter(orderEligible),hasMemo=recordRows.some(x=>x.memo);
  let orderCheck=0,recordCheck=0;
  async function checkOrders(){
   if(!api.menus?.load||!orderCandidates.length)return;const stamp=++orderCheck;const current=()=>registrationCurrent()&&stamp===orderCheck;
   let failed=false;
   for(const x of orderCandidates){if(!current())return;try{const m=await mediaReadDeadline(()=>api.menus.load(trip.id,x.id));if(m===null)continue;if(!m||!Array.isArray(m.items)){failed=true;continue;}for(const i of m.items){if(!Array.isArray(i.orders)){failed=true;continue;}if(i.orders.some(o=>Number(o.qty)>0)){if(current())updateRegistration('주문관리','등록됨');return;}}}catch{failed=true;}}
   if(current())updateRegistration('주문관리',failed?'확인 불가':'미등록');
  }
  async function checkRecords(){
   if(hasMemo||!api.media?.getCover&&!api.media?.list)return;const stamp=++recordCheck;const current=()=>registrationCurrent()&&stamp===recordCheck;
   let failed=!api.media?.getCover;
   if(api.media?.getCover)try{const cover=await mediaReadDeadline(()=>readCover(trip,{strict:true}));if(cover){if(current())updateRegistration('여행기록','등록됨');return;}if(cover!==null)failed=true;}catch{failed=true;}
   if(recordRows.length&&!api.media?.list)failed=true;
   if(trip.route?.cover&&!recordRows.some(x=>x.id===trip.route.cover.scheduleId))failed=true;
   if(api.media?.list)for(const x of recordRows){if(!current())return;try{const photos=await mediaReadDeadline(()=>api.media.list(trip.id,x.id,false));if(!Array.isArray(photos)){failed=true;continue;}if(photos.length){if(current())updateRegistration('여행기록','등록됨');return;}}catch{failed=true;}}
   if(current())updateRegistration('여행기록',failed?'확인 불가':'미등록');
  }
  void checkOrders();void checkRecords();
  const dashboardInfo={
    '여행일정':registration(schedules.length,loaded.coreReadConfirmed===true),
    '여행지도':registration(schedules.some(validCoords),loaded.coreReadConfirmed===true),
    '교통·차량':registration((loaded.serviceSummaries??[]).some(x=>x.kind==='transport')||loaded.extras.cars?.length),
    '숙박·예약':registration(loaded.bookingSummaries?.length||(loaded.serviceSummaries??[]).some(x=>x.kind==='stay')||schedules.some(s=>s.category==='숙박')),
    '경비관리':registration(expenses.length,!api.accounting&&Array.isArray(expenses)),
    '여행준비':registration((loaded.extras.checks??[]).length||(loaded.extras.personal??[]).length,Array.isArray(loaded.extras.checks)&&Array.isArray(loaded.extras.personal)),
    '주문관리':loaded.coreReadConfirmed===true&&!orderCandidates.length?'해당없음':'확인 불가',
    '여행기록':registration(hasMemo),
    '여행통계':registration(schedules.length||expenses.length,!api.accounting&&Array.isArray(loaded.schedules)&&Array.isArray(expenses))
   };
   const updateDashboardLedger=(state,closure,v)=>{const nav=detail.querySelector('.dashboard-menu,.completed-dashboard-menu');if(!nav)return;const ready=state==='ready',known=ready||state==='inactive';const values={'경비관리':expenses.length||ready&&v?.additional>0?'등록됨':known?'미등록':'확인 불가','여행통계':schedules.length||expenses.length||ready&&v?.additional>0?'등록됨':known?'미등록':'확인 불가'};for(const [label,value] of Object.entries(values)){const button=[...nav.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===label);if(button)decorateDashboardButton(button,label,value);}};
  const groupInfo=groups.find(g=>g.id===trip.groupId);const tripMember={...member,masterParticipates:groupInfo?.masterParticipates===true};backTitle.textContent=trip.name;settingsButton.textContent=master?'설정·여행관리':'설정';const hero=add(detail,'div');hero.className='trip-hero compact-hero';hero.dataset.tripTone=presentation.tone;const heroInfo=add(hero,'div');heroInfo.className='device-hero-info';add(heroInfo,'p',String(trip.start).slice(2).replaceAll('-','.')+'~'+String(trip.end).slice(2).replaceAll('-','.'));add(heroInfo,'small',[trip.region||trip.area||trip.country,groupInfo?.name,trip.people+'명'].filter(Boolean).join(' · '));add(heroInfo,'small',displayTripStatus(trip,initialClock.date)+(presentation.tone==='complete'||presentation.tone==='planned'&&prefs.countdown==='hide'?'':' · '+presentation.label) );const copyDay=tripClock(trip,prefs).date,copyContext=trip.status==='여행완료'?'after':copyDay<trip.start?'before':copyDay<=trip.end?'during':null;const copy=travelCopy.pick(copyContext,trip.id+'|'+copyDay,prefs.humor==='on');if(copy&&prefs.humor==='on'){const el=add(hero,'small',copy);el.className='travel-copy';}const weatherBriefing=briefingSchedules(trip,orderedSchedules(schedules),initialClock).slice(0,2);const dashboardWeather=trip.status!=='여행완료'&&initialClock.date<=trip.end&&(initialClock.date>=trip.start||forecastAllowed(trip.start,initialClock.date))?add(detail,'section'):null;if(dashboardWeather){dashboardWeather.className='dashboard-weather';add(dashboardWeather,'strong','여행지 날씨');const grid=add(dashboardWeather,'div');Object.assign(grid.style,{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'8px'});const current=()=>active()&&selected===trip.id&&dashboardWeather.isConnected;const briefing=weatherBriefing;if(!briefing.length)add(grid,'small','여행지 일정 등록 후 날씨를 확인할 수 있습니다.');for(const {s,label} of briefing){const row=add(grid,'div');add(row,'strong',label+' · '+s.place);const date=tripDate(trip.start,s.day);const timing=add(row,'small',tripDay(trip.start,s.day)+' · '+(timed(s)?s.time:'시간 미정'));timing.className='dashboard-briefing-time';const weatherDay=s.routeZone?wallTime(Date.now(),s.routeZone).slice(0,10):initialClock.date;const out=add(row,'small','날씨: 좌표 또는 예보 기간 확인 필요');if(forecastAllowed(date,weatherDay)&&Number.isFinite(s.lat)&&Number.isFinite(s.lng)){out.textContent='날씨 조회 중…';void forecast(s,date,weatherDay).then(w=>{if(current())out.textContent=w.min+'~'+w.max+'℃ · 강수 '+(w.rain===null?'미확인':w.rain+'%');}).catch(()=>{if(current())out.textContent='날씨 조회 실패';});}}}const overseasInfo=mapProvider(trip.scope)==='google'&&trip.status!=='여행완료'?add(detail,'div'):null;if(overseasInfo){overseasInfo.className='dashboard-overseas-info';Object.assign(overseasInfo.style,{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'8px',alignItems:'start'});}if(overseasInfo){const info=mountDestinationInfo(overseasInfo,trip,{fxMode:prefs.fx,showKorea:prefs.koreaClock==='show',active:()=>active()&&selected===trip.id});if(dashboardWeather){const heading=info.querySelector('summary');const time=heading?.querySelector('small');if(time)dashboardWeather.insertBefore(time,dashboardWeather.children[1]);const label=heading?.querySelector('span');if(label)label.textContent='환율 정보';}}if(trip.status!=='여행완료')mountTravelGuide(detail,trip,schedules,{autoOpen:prefs.guide==='auto',api,member:{...tripMember,guideRepresentative:!!member.memberId&&groups.some(g=>g.id===trip.groupId&&representativeIds(g).includes(member.memberId))},active:()=>active()&&selected===trip.id});
  function setDashboardVisibility(on){if(on)backTitle.textContent=trip.name;hero.hidden=!on;hero.style.display=on?'':'none';if(dashboardWeather)dashboardWeather.hidden=!on;if(overseasInfo){overseasInfo.hidden=!on;overseasInfo.style.display=on?'grid':'none';}dashboardNotices.hidden=!on;const manage=detail.querySelector('.manage-actions');if(manage){manage.hidden=!on;if(!on)manage.open=false;}backButton.hidden=!on;settingsButton.hidden=!on;shareButton.hidden=!on||!master;}
  const dashboardNotices=add(detail,'details');dashboardNotices.className='dashboard-notices';add(dashboardNotices,'summary','공지사항');dashboardNotices.open=true;const noticeRows=[...(loaded.extras.notices??[])].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));if(noticeRows.length){const noticeRoot=trip.status==='여행완료'?add(dashboardNotices,'details'):dashboardNotices;if(trip.status==='여행완료'){add(noticeRoot,'summary','공지사항 기록 조회');noticeRoot.open=true;}for(const n of noticeRows.slice(0,2)){const d=add(noticeRoot,'details');add(d,'summary',n.title);add(d,'p',n.body);}}if(trip.status!=='여행완료'&&(noticeRows.length>2||master&&!noticeRows.length)){action(dashboardNotices,noticeRows.length>2?'전체 공지 보기':'공지사항 등록',()=>{if(!leaveAllowed())return;editor.replaceChildren();extrasTab='notices';showExtras();showTab('extras');reveal(extrasPanel);});}if(trip.status==='여행완료'&&noticeRows.length>2){const more=add(dashboardNotices,'details');add(more,'summary','전체 공지 기록');for(const n of noticeRows.slice(2)){const d=add(more,'details');add(d,'summary',n.title);add(d,'p',n.body);}}if(dashboardNotices.childElementCount===1)dashboardNotices.remove();
  const detailCover=add(hero,'div');detailCover.className='detail-trip-cover';Object.assign(detailCover.style,{width:'56px',height:'42px',aspectRatio:'4 / 3',float:'left',marginRight:'8px'});hero.prepend(detailCover);
  const detailImage=add(detailCover,'div');bindCoverEdit(detailCover,trip,{inDetail:true});const coverPlan=loaded.plan??emptyPlan();mountCover(detailImage,coverPlan,{trip});Object.assign(detailImage.style,{width:'100%',height:'100%',overflow:'hidden'});
  if(api.media?.getCover||trip.route?.cover){void tripCoverPhoto(trip).then(photo=>{if(photo&&active()&&selected===trip.id&&detailImage.isConnected)mountCover(detailImage,coverPlan,{trip,photo});}).catch(()=>{});}
  const coverTools=add(hero,'details');coverTools.className='device-cover-tools';coverTools.hidden=true;add(coverTools,'summary','대표사진 변경');
  if(master&&api.media?.saveCover&&trip.status!=='여행완료'&&!trip.archived){
   const coverEditor=add(coverTools,'details');add(coverEditor,'summary','독립 대표사진 등록');
   const catalogPicker=add(coverEditor,'details');add(catalogPicker,'summary','기본 사진 150장 선택');
   const gallery=add(catalogPicker,'div');Object.assign(gallery.style,{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:'6px'});
   catalogPicker.addEventListener('toggle',()=>{if(!catalogPicker.open||gallery.childElementCount)return;for(const asset of catalog){const choice=action(gallery,'',async()=>{if(!leaveAllowed())return;try{const response=await fetch(asset.src);if(!response.ok)throw Error('기본 사진 불러오기 실패');const image=await compressImage(await response.blob());await api.media.saveCover(trip.id,image);await refresh();}catch(e){error(e);}});choice.setAttribute('aria-label',asset.alt);choice.dataset.coverId=asset.id;const img=add(choice,'img');img.src=asset.src;img.alt=asset.alt;img.loading='lazy';img.style.width='100%';img.style.aspectRatio='4 / 3';add(choice,'small',asset.alt);}});
   const file=add(coverEditor,'input');file.type='file';file.accept='image/*';file.setAttribute('aria-label','대표사진 파일');
   const preview=add(coverEditor,'img');preview.alt='압축 대표사진 미리보기';preview.hidden=true;Object.assign(preview.style,{width:'96px',aspectRatio:'4 / 3',objectFit:'cover'});const previewStatus=add(coverEditor,'small');previewStatus.setAttribute('role','status');
   let prepared=null,version=0;
   const save=action(coverEditor,'대표사진 저장',async()=>{if(!leaveAllowed()||!prepared)return;const image=prepared;file.disabled=true;try{await api.media.saveCover(trip.id,image);await refresh();}catch(e){error(e);}finally{file.disabled=false;}});save.disabled=true;
   file.addEventListener('change',async()=>{const stamp=++version;prepared=null;preview.hidden=true;preview.removeAttribute('src');save.disabled=true;previewStatus.textContent='';const selectedFile=file.files?.[0];if(!selectedFile)return;previewStatus.textContent='사진 압축 중…';try{const image=await compressImage(selectedFile);if(stamp!==version||!coverEditor.isConnected)return;prepared=image;preview.src=image.image;preview.hidden=false;previewStatus.textContent=image.width+' × '+image.height;save.disabled=false;}catch(e){if(stamp===version&&coverEditor.isConnected)previewStatus.textContent=e.message||'사진 압축 실패';}});
   action(coverEditor,'독립 대표사진 해제',async()=>{if(!leaveAllowed()||!confirm('독립 대표사진을 해제할까요?'))return;try{await api.media.removeCover(trip.id);await refresh();}catch(e){error(e);}});
  }
  function mountScheduleCoverChooser(host,linked){
   const chooser=add(host,'details');add(chooser,'summary','대표 사진 선택');add(chooser,'small',linked?'독립 대표사진이 등록된 경우 우선 표시됩니다. 해제하면 지정한 일정 사진을 표시합니다.':'기존 일정 사진은 보존하고 대표사진에 복사합니다.');
   const options=add(chooser,'select');options.setAttribute('aria-label','사진이 있는 일정');
   for(const s of schedules)add(options,'option',s.day+'일차 · '+s.place).value=s.id;
   const photos=add(chooser,'div');
   const commit=async(cover,p)=>{
    if(!leaveAllowed()||!confirm(cover?'이 사진을 대표 사진으로 지정할까요?':'자동 대표 이미지로 되돌릴까요?'))return;
    if(linked)await store.setRouteCover(loaded.trip,cover);
    else if(p)await api.media.saveCover(trip.id,{image:p.image,width:p.width,height:p.height});
    else await api.media.removeCover(trip.id);
    await refresh();
   };
   if(schedules.length)action(chooser,'일정 사진 불러오기',async()=>{
    const scheduleId=options.value,rows=await api.media.list(trip.id,scheduleId,false);
    if(!photos.isConnected||scheduleId!==options.value)return;
    photos.replaceChildren();if(!rows.length)add(photos,'small','등록된 사진 없음');
    for(const p of rows){const b=action(photos,'사진 '+p.id,()=>commit({scheduleId,slot:p.id},p));const img=add(b,'img');img.width=70;img.alt='';img.src=p.image;}
   });
   options.onchange=()=>photos.replaceChildren();
   if(linked?trip.route?.cover:api.media.removeCover)action(chooser,'자동 이미지로 전환',()=>commit(null));
  }
  if(!loaded.plan&&master&&trip.status!=='여행완료'&&schedules.length&&api.media?.list&&api.media?.saveCover)mountScheduleCoverChooser(coverTools,false);
  if(loaded.plan){
   const route=add(hero,'details');route.className='route-summary';add(route,'summary',routeText(loaded.plan)||'방문지 미정');
   for(const v of loaded.plan.visits.filter(x=>!x.archived)){
    const d=loaded.plan.destinations.find(x=>x.id===v.destinationId);
    const type={stay:'체류',move:'이동',mixed:'복합'}[v.segmentType];
    const dateStatus=Object.hasOwn(v,'dateLocked')?(v.dateLocked?'날짜 고정':'날짜 고정 안 함'):{confirmed:'확정',planned:'예정',undecided:'미정'}[v.state];
    add(route,'p',[routeLabel(d),type,v.start||'미정',v.end||'미정',dateStatus,d.zone,d.currency].filter(Boolean).join(' · '));
   }
   renderConnections(route,schedules);
   mountWaypointSummary(hero,loaded.waypoints??[],loaded.plan,trip.scope);
   const bookingArea=add(hero,'section');bookingArea.className='dashboard-booking-target';
   mountServiceSummaries(bookingArea,(loaded.serviceSummaries??[]).filter(x=>x.kind==='stay'));
   mountBookingSummaries(bookingArea,loaded.bookingSummaries);
   mountStayLinks(bookingArea,loaded.trip);
   mountSegmentExpenseLinks(hero,loaded.trip);
   if(master&&store.setRouteCover&&api.media?.list&&trip.status!=='여행완료')mountScheduleCoverChooser(coverTools,true);
  }
  if(coverTools.childElementCount===1)coverTools.remove();else action(coverTools,'대표사진 편집 닫기',()=>{coverTools.open=false;coverTools.hidden=true;detailCover.focus();});
  let bookingTarget=hero.querySelector('.dashboard-booking-target');if(!bookingTarget){bookingTarget=add(hero,'section');bookingTarget.className='dashboard-booking-target';mountBookingSummaries(bookingTarget,loaded.bookingSummaries);mountStayLinks(bookingTarget,loaded.trip);}if(!bookingTarget.textContent.trim())add(bookingTarget,'small','등록된 숙박·예약 정보 없음');const bookingDisclosure=add(hero,'details');bookingDisclosure.className='device-booking-disclosure';add(bookingDisclosure,'summary','숙박·예약 상세');bookingDisclosure.append(bookingTarget);
  const utilities=add(hero,'details');utilities.className='trip-utilities';utilities.hidden=true;add(utilities,'summary','오프라인 · 여행 도구');const outbox=offlineScope&&mountOfflineSyncPanel(utilities,{api,scope:{...offlineScope,tripId:trip.id},active:()=>active()&&selected===trip.id&&hero.isConnected});
  if(offlinePrepare){const prep=mountOfflinePreparation(utilities,()=>offlinePrepare.save(trip.id,()=>active()&&selected===trip.id&&hero.isConnected),{active:()=>active()&&selected===trip.id&&hero.isConnected});const note=preparationNotice(trip,tripClock(trip,prefs),prefs);if(note)add(utilities,'small',note);}if(trip.status!=='여행완료')releaseWake=mountTravelWakeLock(utilities,{enabled:prefs.wakeLock==='on'&&displayStatus(trip,tripClock(trip,prefs).date)==='여행중',active:()=>active()&&selected===trip.id&&hero.isConnected&&!root.closest('section')?.hidden});
  if(api.guideNotes?.list)mountOfflineGuide(utilities,{active:()=>active()&&selected===trip.id&&hero.isConnected,load:async selection=>{if(!leaveAllowed())throw Error('현재 입력 내용을 먼저 확인하세요.');const fresh=await store.getTrip(trip.id);if(fresh.trip.archived)throw Error('보관된 여행입니다.');const extras=selection.includes('notices')?await api.extras.load(trip.id):{};const notes=selection.includes('notes')||selection.includes('photos')?await api.guideNotes.list(trip.id):[];return {trip:fresh.trip,schedules:fresh.schedules,notices:extras.notices??[],checks:extras.checks??[],notes};}});

  let revealSync=()=>reveal(outbox);const wrap=['complete','review'].includes(presentation.tone)?mountTripWrap(hero,{
   facts,summary:sum,trip,count:schedules.length,total:presentation.total,complete:presentation.tone==='complete',
   scope:offlineScope,session:()=>api.session(),sync:outbox,showSync:()=>revealSync(),active:()=>active()&&selected===trip.id,accounting:api.accounting
  }):null;
  if(master&&trip.status==='여행완료'){const tools=add(hero,'details');tools.className='manage-actions';add(tools,'summary','설정·여행관리');action(tools,'개인 설정',()=>{if(leaveAllowed())onPanel('settingsPanel');});action(tools,'이 여행 공유',()=>{if(leaveAllowed())onPanel('sharePanel');});action(tools,'이 여행 자료관리',()=>{if(leaveAllowed())onPanel('backupPanel');});mountPermanentDelete(tools,trip);}if(trip.status==='여행완료'){const completedPanels={};for(const key of ['records','schedule','orders','map','transport','booking','ledger','checks','stats']){const panel=add(detail,'div');panel.className='trip-view';panel.dataset.view=key;panel.hidden=true;completedPanels[key]=panel;}let completedReturn=null;function showCompleted(key,target){if(!leaveAllowed())return;setDashboardVisibility(!key);completedNav.hidden=!!key;completedNav.style.display=key?'none':'grid';for(const [k,p] of Object.entries(completedPanels))p.hidden=k!==key;if(completedReturn)completedReturn.hidden=!key;if(key){backTitle.textContent=trip.name+' · '+({records:'여행기록',schedule:'여행일정',orders:'주문관리',map:'여행지도',transport:'교통·차량',booking:'숙박·예약',ledger:'경비관리',checks:'여행준비',stats:'여행통계'}[key]??'');if(target?.tagName==='DETAILS')target.open=true;root.scrollIntoView({block:'start',behavior:'instant'});}}add(completedPanels.records,'p','완료된 여행 · 기록 조회 전용');let archivedGuide=null;if(api.guideNotes){archivedGuide=add(completedPanels.records,'details');add(archivedGuide,'summary','상황별 메모 기록');
   phaseLink(wrap.actions,'folder','여행 메모',()=>showCompleted('records',archivedGuide));const stageSelect=add(archivedGuide,'select');stageSelect.setAttribute('aria-label','기록 상황 선택');for(const k of guideStages){const o=add(stageSelect,'option',GUIDES[k].title);o.value=k;}const notes=mountGuideNotes(archivedGuide,{trip,api,member,stage:()=>stageSelect.value,readOnly:true,active:()=>active()&&selected===trip.id});stageSelect.onchange=()=>notes?.changeStage();}const history=add(completedPanels.records,'details');history.className='completed-trip-history';const completedParts={};add(history,'summary','완료 여행의 사진·메모 기록');for(const [kind,rows] of [['schedules',[...schedules,...(master?loaded.archivedSchedules:[])]],['expenses',[...expenses,...(master?loaded.archivedExpenses:[])]]]){const part=add(history,'details');completedParts[kind]=part;add(part,'summary',kind==='schedules'?'일정':'지출·영수증');
   phaseLink(wrap.actions,kind==='schedules'?'camera':'wallet',kind==='schedules'?'일정·사진':'지출·영수증',()=>showCompleted(kind==='schedules'?'records':'ledger',kind==='schedules'?history:part));for(const x of rows){const a=add(part,'article');add(a,'strong',x.place+(x.archived?' · 보관':'')+' · '+fmt(kind==='schedules'?x.budget:x.amount));if(kind==='schedules'){
    add(a,'small',tripDay(trip.start,x.day)+' '+(timed(x)?x.time:'시간 미정')).prepend(categoryIcon('schedule',x.category));
    const record=add(history,'article');add(record,'strong',x.place+(x.archived?' · 보관':''));if(x.memo)add(record,'p',x.memo);if(api.media)mountMedia({root:record,api,tripId:trip.id,key:x.id,writable:false,error,active:()=>active()&&selected===trip.id&&record.isConnected});
    const link=add(a,'a','장소 연결');link.href=locationLink(x,trip.scope);link.target='_blank';link.rel='noopener noreferrer';
   }else{
    add(a,'small',x.cat).prepend(categoryIcon('ledger',x.cat));
    appendExpenseFxDetails(a,x,prefs.currency);
   }if(api.media&&kind==='expenses'&&(master||x.authorMemberId===member.memberId))mountMedia({root:a,api,tripId:trip.id,key:x.id,receipt:kind==='expenses',writable:false,error,active:()=>active()&&selected===trip.id&&a.isConnected});}}completedPanels.schedule.append(completedParts.schedules);completedParts.schedules.open=true;history.open=true;completedPanels.ledger.append(completedParts.expenses);const completedOrders=add(completedPanels.orders,'div');const orderRows=orderCandidates;if(!orderRows.length)add(completedOrders,'small','등록된 식당·카페 일정 없음');else if(!api.menus)add(completedOrders,'small','주문 자료 조회 기능을 사용할 수 없습니다.');if(api.menus)for(const x of orderRows){const a=add(completedOrders,'article');add(a,'strong',x.place);mountMenu({root:a,api,member:tripMember,tripId:trip.id,schedule:x,roster,error,active:()=>active()&&selected===trip.id&&a.isConnected,readOnly:true});}completedPanels.ledger.setAttribute('aria-label','경비관리');const combined=add(completedPanels.stats,'div'),scope=add(completedPanels.stats,'p'),legacyStats=add(completedPanels.stats,'div'),legacySettlement=add(completedPanels.ledger,'div');
  renderLedger(legacyStats,schedules,expenses,CATEGORIES,trip,{showPerPerson:prefs.perPerson==='show'});renderSettlement(legacySettlement,trip,schedules,expenses,CATEGORIES);
  const completedMap=add(completedPanels.map,'section');completedMap.className='completed-route-map';const mapRows=orderedSchedules(schedules);if(mapRows.length)renderRoute(completedMap,mapRows,{start:trip.start,scope:trip.scope,weather:false,showList:false,defaultOpen:false});else add(completedMap,'small','등록된 일정 없음');const completedTransport=add(completedPanels.transport,'section'),completedBooking=add(completedPanels.booking,'section'),completedChecks=add(completedPanels.checks,'section'),completedNotices=node('section');completedPanels.checks.append(utilities);utilities.hidden=false;revealSync=()=>showCompleted('checks',outbox);completedPanels.booking.append(bookingDisclosure);for(const el of [...hero.querySelectorAll('.route-summary,.segment-waypoint-summary')])completedPanels.records.prepend(el);const wrapBox=hero.querySelector('.trip-wrap');if(wrapBox)completedPanels.stats.prepend(wrapBox);add(completedTransport,'h3','교통·차량 기록');add(completedBooking,'h3','숙박·예약 기록');mountServiceSummaries(completedTransport,(loaded.serviceSummaries??[]).filter(x=>x.kind==='transport'));mountServiceSummaries(completedBooking,(loaded.serviceSummaries??[]).filter(x=>x.kind==='stay'));mountBookingSummaries(completedBooking,loaded.bookingSummaries);if(!completedBooking.querySelector('details'))add(completedBooking,'small','등록된 숙박·예약 기록 없음');renderExtras({root:completedChecks,sections:{notices:completedNotices,checks:completedChecks,cars:completedTransport},tripId:trip.id,data:loaded.extras,api,member:tripMember,roster:roster.filter(m=>inMemberGroup(m,trip.groupId)),reload:()=>select(trip.id),error,active:()=>active()&&selected===trip.id,readOnly:true});const completedNav=add(detail,'nav');completedNav.className='completed-dashboard-menu';completedNav.setAttribute('aria-label','완료 여행 조회 메뉴');Object.assign(completedNav.style,{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:'6px',width:'100%',maxWidth:'100%',minWidth:'0',boxSizing:'border-box'});detail.insertBefore(completedNav,completedPanels.records);completedReturn=action(detail,'여행 메뉴로 돌아가기',()=>{showCompleted(null);root.scrollIntoView({block:'start'});});completedReturn.className='dashboard-return';completedReturn.style.marginBlock='4px';completedReturn.hidden=true;detail.insertBefore(completedReturn,completedPanels.records);for(const [label,key,target] of [['여행일정','schedule',completedParts.schedules],['여행지도','map',completedMap],['교통·차량','transport',completedTransport],['숙박·예약','booking',completedBooking],['경비관리','ledger',completedParts.expenses],['여행준비','checks',completedChecks],['주문관리','orders',completedOrders],['여행기록','records',archivedGuide],['여행통계','stats',legacyStats]]){const button=action(completedNav,label,()=>{if(target?.tagName==='DETAILS')target.open=true;if(label==='여행지도'){const map=target.querySelector('details');if(map)map.open=true;}showCompleted(key,target);backTitle.textContent=trip.name+' · '+label;});Object.assign(button.style,{minHeight:'46px',minWidth:'0',width:'100%',maxWidth:'100%',boxSizing:'border-box',whiteSpace:'normal',overflowWrap:'anywhere',paddingInline:'4px'});button.style.setProperty('min-height','46px','important');button.style.setProperty('height','46px','important');decorateDashboardButton(button,label,dashboardInfo[label]);}legacySettlement.hidden=!!api.accounting;scope.hidden=!api.accounting;scope.textContent='아래 항목별 통계는 기존 지출 원본 기준입니다.';
  if(api.accounting){const panel=mountGroupAccountingPanel(completedPanels.ledger,{api:api.accounting,trip,member,roster:roster.filter(m=>m.active===true&&inMemberGroup(m,trip.groupId)),masterParticipates:tripMember.masterParticipates,readOnly:true,fxMode:prefs.fx,active:()=>active()&&selected===trip.id,onReopened:refresh,allowFinalization:true,offlineScope,onLedger:({state,closure,totals:v})=>{
   if(!combined.isConnected||!active()||selected!==trip.id)return;wrap.ledger({state,closure,totals:v});updateDashboardLedger(state,closure,v);combined.replaceChildren();legacySettlement.hidden=state!=='inactive';scope.hidden=state==='inactive';
   if(state==='inactive')return;if(state!=='ready'){add(combined,'p',state==='restricted'?'공동 장부 조회 권한이 없습니다.':state==='error'?'공동 장부 확인 실패 · 가계부를 다시 확인하세요.':'공동 장부 확인 중');return;}
   add(combined,'h3','통합 지출 요약');for(const [label,value] of [['기존 지출 원본',v.original],['추가 확정 공동 장부 지출',v.additional],['전체 기록 지출',v.combined],['공동 부담 비용',v.common],['공금 개인사용',v.personalFund]])add(combined,'p',label+' '+fmt(value));
   add(combined,'small','회비·송금 및 본인 전용 개인 가계부는 합산하지 않습니다. 기존 정산 제외 지출도 기존 원본 합계에는 포함됩니다.');
   if(v.unclassified||v.pending||v.estimated)add(combined,'small','미분류 '+v.unclassified+'건 · 대납 확인 대기 '+v.pending+'건 · 카드 청구액 미확정 '+v.estimated+'건 · 잠정 결과');
   add(combined,'small',closure?.state==='closed'?'최종 정산 확정':'여행 완료와 정산 확정은 별개입니다. 정산 확정 여부를 확인하세요.');
  }});
   if(panel)phaseLink(wrap.actions,'wallet','참여자별 정산',()=>showCompleted('ledger',panel.sharedSection));
   void panel?.loadLedgerSummary?.();}if(master)action(detail.querySelector('.manage-actions')??detail,'여행 재개방',async()=>{if(!confirm('완료 상태를 해제하고 수정 가능한 상태로 되돌릴까요?'))return;await store.setCompleted(trip.id,false);await refresh();});return;}
  if(master){const manage=add(detail,'details');manage.className='manage-actions';add(manage,'summary','설정·여행관리');action(manage,'개인 설정',()=>{if(leaveAllowed())onPanel('settingsPanel');});action(manage,'이 여행 공유',()=>{if(leaveAllowed())onPanel('sharePanel');});action(manage,'이 여행 자료관리',()=>{if(leaveAllowed())onPanel('backupPanel');});if(!Object.hasOwn(trip,'scheduleRevision')&&api.backup&&typeof store.activateScheduleGuard==='function')action(manage,'일정 관리 활성화',async()=>{
    if(writeBusy()||hasEditor()||changed)throw Error('입력 내용을 저장하고 최신 자료를 확인하세요.');
    if(!confirm('이 여행의 일정 관리 기능을 활성화합니다. 다른 기기의 구버전 앱에서는 이후 일정 저장이 차단됩니다. 다른 기기의 편집을 끝내고 전체 백업을 진행할까요?'))return;
    saving=true;const current=()=>active()&&selected===trip.id;let committed=false;
    const download=(value,stage)=>{const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download='TripOh-'+stage+'-'+trip.id+'-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    try{status('활성화 전 전체 백업 중');const before=await api.backup.exportTrip(trip.id,{active:current,full:true});if(!current())return;const expectedRoot=before.records.find(r=>r.path.length===2)?.data;if(!expectedRoot)throw Error('백업 여행 원본 확인');download(before,'before-activation');
     if(!confirm('다운로드된 백업 파일을 확인했으며 다른 기기에서 편집하지 않는 상태인가요? 활성화 후 구버전에서는 일정 저장이 제한됩니다.'))return;
     if(changed||!current())throw Error('여행 상태가 변경되었습니다. 다시 확인하세요.');
     await store.activateScheduleGuard(trip.id,{expectedRoot,active:current});committed=true;if(!current())return;
     const server=await store.getTripAccess(trip.id);if(!Number.isSafeInteger(server.scheduleRevision)||server.scheduleRevision<0)throw Error('서버 변경번호 확인 필요');
     const after=await api.backup.exportTrip(trip.id,{active:current,full:true});if(after.schema!==5)throw Error('활성화 후 V5 백업 확인 필요');if(!current())return;download(after,'after-activation');const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;const schedulesIn=a=>JSON.stringify(canonical(a.records.filter(r=>r.path.length===4&&r.path[2]==='schedules').slice().sort((a,b)=>a.path.join('/').localeCompare(b.path.join('/')))));const same=schedulesIn(before)===schedulesIn(after);await select(trip.id);status(same?'일정 관리 활성화 확인 · V5 백업 다운로드 요청 완료. 파일을 확인하세요.':'일정 관리 활성화 완료 · 전후 일정 자료가 다릅니다. 두 백업을 보존하고 최신 일정을 확인하세요. 보호 장치는 유지됩니다.');
    }catch(e){if(current()){status((committed?'활성화 요청은 완료되었습니다. 후속 확인 실패 · 보호 장치를 해제하지 않습니다. ':'활성화 또는 백업 결과 확인 필요 · 다시 실행 전 새로고침하세요. ')+(e?.message??String(e)));}}finally{saving=false;}
   });action(manage,'여행 완료 확정',async()=>{if(displayStatus(trip,tripToday(trip))!=='완료 대기중')throw Error('여행이 끝난 후 일정을 완료할 수 있습니다.');if(hasEditor())throw Error('입력 중인 내용을 먼저 저장하거나 취소하세요.');if(changed)throw Error('변경 내용을 먼저 갱신하세요.');if(!confirm((wrap?wrap.warning()+'\n사진·메모 및 미전송 기록을 확인하세요.\n':'')+'여행을 완료하면 일정·가계부 등 일반 수정이 잠깁니다. 마스터의 여행 영구 삭제는 가능합니다. 완료할까요?'))return;await store.setCompleted(trip.id,true);await refresh();});mountPermanentDelete(manage,trip);action(manage,'여행 수정',()=>tripEditor(trip));action(manage,'여행 보관',async()=>{if(!leaveAllowed())return;if(!confirm('여행을 보관함으로 이동할까요? 기존 공유 링크가 차단됩니다.'))return;if(!confirm('다시 확인합니다. 기록은 보존되지만 기존 공유 링크는 복구되지 않습니다.'))return;await store.archiveTrip(trip.id,true);await refresh();});}
  const summary=add(detail,'div');summary.className='money-summary';for(const [label,value] of [['예산',sum.budget],['지출',sum.actual],['잔액',sum.budget-sum.actual]]){const c=add(summary,'div');add(c,'small',label);add(c,'strong',fmt(value));}const pure=add(detail,'small',(api.accounting?'기존 원본 순수 여행비용 ':'순수 여행비용 ')+fmt(sum.pureActual));if(api.accounting){summary.children[1].querySelector('small').textContent='기존 지출';summary.children[2].querySelector('small').textContent='기존 기준 잔액';}pure.className='pure-summary';
  const tabs=add(detail,'nav');tabs.className='trip-tabs focus-tabs';tabs.hidden=true;tabs.style.display='none';tabs.setAttribute('aria-label','여행 상세 메뉴');const panels={};const tabButtons={};for(const [key,label] of [['schedule','일정·지도'],['ledger','가계부'],['extras','공지·준비·차량'],['orders','메뉴 주문']]){const b=add(tabs,'button',key==='extras'?'준비·차량':key==='orders'?'주문':label);b.type='button';iconButton(b,{schedule:'calendar',ledger:'wallet',extras:'checklist',orders:'utensils'}[key],key==='extras'?'공지·준비물·차량':label,{schedule:'일정·지도',ledger:'가계부',extras:'준비·차량',orders:'주문'}[key]);b.dataset.tone={schedule:'schedule',ledger:'money',extras:'extras',orders:'orders'}[key];tabButtons[key]=b;}
  for(const key of [...Object.keys(tabButtons),'booking']){const p=add(detail,'div');p.className='trip-view';p.dataset.view=key;panels[key]=p;}
  function showTab(key){if(key!=='dashboard'&&!panels[key])return;viewTab=key;if(key==='dashboard')submenuTarget='';setDashboardVisibility(key==='dashboard');if(key!=='dashboard')backTitle.textContent=trip.name+' · '+({schedule:submenuTarget==='map'?'여행지도':submenuTarget==='records'?'여행기록':'여행일정',extras:extrasTab==='cars'?'교통·차량':extrasTab==='notices'?'공지사항':'여행준비',booking:'숙박·예약',ledger:ledgerTab==='stats'?'여행통계':'경비관리',orders:'주문관리'}[key]??'');for(const el of schedulePanel.children){const mapOnly=key==='schedule'&&submenuTarget==='map';if(mapOnly&&el!==mapRoot&&el!==dayBar){if(!el.hidden){el.dataset.ui004Hidden='true';el.hidden=true;}}else if(el.dataset.ui004Hidden==='true'){el.hidden=false;delete el.dataset.ui004Hidden;}}dashboardMenu.hidden=key!=='dashboard';dashboardMenu.style.display=key==='dashboard'?'grid':'none';dashboardReturn.hidden=key==='dashboard';const prep=detail.querySelector('.trip-prep');if(prep)prep.hidden=key!=='schedule';summary.hidden=key!=='ledger';pure.hidden=key!=='ledger';for(const k of Object.keys(panels)){panels[k].hidden=k!==key;tabButtons[k]?.setAttribute('aria-current',String(k===key));}extraNav.hidden=key==='extras'&&submenuTarget==='cars';ledgerTabs.hidden=key==='ledger'&&submenuTarget==='stats';ledgerHeader.hidden=!ledgerHeader.childElementCount||(key==='ledger'&&submenuTarget==='stats');if(key==='ledger')void accountingPanel?.loadLedgerSummary?.();}
  for(const key of Object.keys(tabButtons))tabButtons[key].onclick=()=>{if(key===viewTab)return;if(!leaveAllowed())return;editor.replaceChildren();showTab(key);panels[key].scrollIntoView({block:'start',behavior:'instant'});};
  const schedulePanel=panels.schedule,ledgerPanel=panels.ledger,extrasPanel=panels.extras;panels.booking.append(bookingDisclosure);for(const el of [...hero.querySelectorAll('.route-summary,.segment-waypoint-summary')])schedulePanel.append(el);const segmentExpense=hero.querySelector('.segment-expense-panel');if(segmentExpense)ledgerPanel.append(segmentExpense);const tripWrap=hero.querySelector('.trip-wrap');if(tripWrap)(detail.querySelector('.manage-actions')??ledgerPanel).append(tripWrap);
  const dashboardMenu=add(detail,'nav');dashboardMenu.className='dashboard-menu';dashboardMenu.setAttribute('aria-label','여행 대시보드 메뉴');Object.assign(dashboardMenu.style,{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:'6px',width:'100%',maxWidth:'100%',minWidth:'0',boxSizing:'border-box'});detail.insertBefore(dashboardMenu,tabs);const dashboardReturn=action(detail,'여행 메뉴로 돌아가기',()=>{if(leaveAllowed()){const previous=viewTab;editor.replaceChildren();showTab('dashboard');if(previous==='orders'||previous==='schedule')void checkOrders();if(previous==='schedule')void checkRecords();root.scrollIntoView({block:'start'});}});dashboardReturn.className='dashboard-return';dashboardReturn.style.marginBlock='4px';detail.insertBefore(dashboardReturn,tabs);
  let explicitDashboardMap=false;
  const openDashboardView=(key,target)=>{if(!leaveAllowed())return;submenuTarget=target;explicitDashboardMap=key==='schedule'&&target==='map';editor.replaceChildren();if(key==='extras'){extrasTab=target;showExtras();}if(key==='ledger'){ledgerTab=target;showLedger();}showTab(key);if(key==='schedule'&&target==='map'){if(prefs.map==='hide')renderDayMap(true);const map=mapRoot.querySelector('details');if(map)map.open=true;}else if(prefs.map==='hide'&&mapRoot.childElementCount)renderDayMap();if(key==='schedule'&&target==='records'){setDetailMode(true);}if(key==='booking')bookingDisclosure.open=true;backTitle.textContent=trip.name+' · '+({'schedule':target==='map'?'여행지도':target==='records'?'여행기록':'여행일정','extras':target==='cars'?'교통·차량':'여행준비','booking':'숙박·예약','ledger':target==='stats'?'여행통계':'경비관리','orders':'주문관리'}[key]??'');root.scrollIntoView({block:'start',behavior:'instant'});};
  for(const [label,key,target] of [['여행일정','schedule',''],['여행지도','schedule','map'],['교통·차량','extras','cars'],['숙박·예약','booking','booking'],['경비관리','ledger','expenses'],['여행준비','extras','checks'],['주문관리','orders',''],['여행기록','schedule','records'],['여행통계','ledger','stats']]){const b=action(dashboardMenu,label,()=>openDashboardView(key,target));Object.assign(b.style,{minWidth:'0',width:'100%',maxWidth:'100%',boxSizing:'border-box',whiteSpace:'normal',overflowWrap:'anywhere',paddingInline:'4px'});b.style.setProperty('min-height','46px','important');b.style.setProperty('height','46px','important');decorateDashboardButton(b,label,dashboardInfo[label]);}

  if(presentation.tone==='planned'){
   const prep=add(schedulePanel,'section');prep.className='phase-summary trip-prep';
   schedulePanel.prepend(prep);
   add(prep,'strong',presentation.total+'일 · 일정 '+schedules.length+'건 · 예상 예산 '+fmt(sum.budget));
   const prepMore=add(prep,'details');add(prepMore,'summary','준비·날짜별 요약');add(prepMore,'small','공용 준비물 '+facts.checks+' · 내 준비물 '+facts.personal+' · 예약·확인 '+facts.reservation);
   if(facts.fixed||facts.untimed)add(prepMore,'small','시간 고정 '+facts.fixed+'건 · 시간 미정 '+facts.untimed+'건');
   const buttons=add(prepMore,'div');buttons.className='phase-actions';
   phaseLink(buttons,'checklist','준비물 확인',()=>{
    if(!leaveAllowed())return;
    editor.replaceChildren();extrasTab='checks';showExtras();showTab('extras');reveal(extrasPanel);
   });
   phaseLink(buttons,'calendar','날짜별 요약',()=>{switchDay('all');});
  }
  if(presentation.tone==='review'){
   phaseLink(wrap.actions,'wallet','가계부 확인',()=>{
    if(!leaveAllowed())return;
    editor.replaceChildren();ledgerTab='expenses';showLedger();showTab('ledger');reveal(expenseList);
   });
   if(schedules.length){
    const select=add(wrap.actions,'select');select.setAttribute('aria-label','사진·메모 일정 선택');
    for(const s of orderedSchedules(schedules))add(select,'option',s.day+'일차 · '+s.place).value=s.id;
    phaseLink(wrap.actions,'camera','사진·메모',async()=>{
     const s=schedules.find(x=>x.id===select.value);
     if(s)await focusSchedule(trip,s).catch(error);
    });
   }
   const guide=detail.querySelector('.travel-guide');
   if(guide)phaseLink(wrap.actions,'folder','여행 기록',()=>{if(!leaveAllowed())return;extrasTab='checks';showExtras();showTab('extras');reveal(guide);});
   if(master)phaseLink(wrap.actions,'checklist','완료 전 확인',()=>reveal(detail.querySelector('.manage-actions')));
  }
  const dayBar=add(schedulePanel,'div');dayBar.className='action-row day-toolbar';dayBar.setAttribute('aria-label','일정 조작');Object.assign(dayBar.style,{gap:'4px',marginBlock:'4px'});const count=Math.min(366,Math.max(1,daysBetween(trip.start,trip.end)+1||1));const dateControls=add(dayBar,'div');dateControls.className='day-date-controls';Object.assign(dateControls.style,{display:'grid',gridTemplateColumns:'36px minmax(0,1fr) 36px',gap:'4px',alignItems:'center',width:'100%',minWidth:'0'});const previousDay=action(dateControls,'‹',()=>switchDay(String(Math.max(1,(Number(dayFilter)||1)-1))));previousDay.setAttribute('aria-label','이전 날짜');previousDay.title='이전 날짜';const daySelect=add(dateControls,'select');daySelect.style.minWidth='0';daySelect.setAttribute('aria-label','일정 일차 선택');for(const [key,label] of [['all','전체'],...Array.from({length:count},(_,i)=>[String(i+1),(i+1)+'일차 · '+tripDay(trip.start,i+1)+(initialClock.date===tripDate(trip.start,i+1)?' · 오늘':'')])]){const o=add(daySelect,'option',label);o.value=key;}if(dayFilter==='auto')dayFilter=entryDay(trip,initialClock,prefs,count);daySelect.value=dayFilter;if(!daySelect.value){dayFilter='1';daySelect.value='1';}
  const segmentSelect=add(dayBar,'select');segmentSelect.setAttribute('aria-label','일정 구간 선택');
  for(const [key,label] of [['all','전체 구간'],...(loaded.plan?.visits??[]).filter(v=>!v.archived).map((v,i)=>[v.id,(i+1)+'구간 · '+(loaded.plan.destinations.find(d=>d.id===v.destinationId)?.city||loaded.plan.destinations.find(d=>d.id===v.destinationId)?.region||v.id)]),['unlinked','미연결 일정']]){const o=add(segmentSelect,'option',label);o.value=key;}
  let segmentFilter='all',detailMode=false;
  const visibleSchedules=()=>schedules.filter(s=>segmentFilter==='all'||(segmentFilter==='unlinked'?!s.visitId:s.visitId===segmentFilter));
  const nextDay=action(dateControls,'›',()=>switchDay(String(Math.min(count,(Number(dayFilter)||1)+1))));nextDay.setAttribute('aria-label','다음 날짜');nextDay.title='다음 날짜';
  let crossDay=null;
  const dayList=add(schedulePanel,'div');
  segmentSelect.onchange=()=>{if(!leaveAllowed()){segmentSelect.value=segmentFilter;return;}segmentFilter=segmentSelect.value;editor.replaceChildren();renderDays();renderDayMap();};
  const modeButton=action(dayBar,'상세 목록',()=>setDetailMode(!detailMode));
  function setDetailMode(value){detailMode=value;for(const d of dayList.querySelectorAll(value?'.day-overview,.period-card>details,.schedule-more':'.schedule-more'))d.open=value;modeButton.textContent=value?'간편 목록':'상세 목록';modeButton.setAttribute('aria-label',modeButton.textContent);modeButton.setAttribute('aria-pressed',String(value));modeButton.title=value?'현재 상세 목록 · 간편 목록으로 전환':'현재 간편 목록 · 상세 목록으로 전환';}
  setDetailMode(false);
  function switchDay(value){
   if(!leaveAllowed())return;
   dayFilter=daySelect.value=value;editor.replaceChildren();renderDays();renderDayMap();reveal(dayBar);return true;
  }
  if(presentation.tone==='during'){
   phaseLink(dayBar,'calendar','오늘',()=>switchDay(String(presentation.day)));
  }
  const mapRoot=add(schedulePanel,'div');mapRoot.className='unified-map';const renderDayMap=(explicit=explicitDashboardMap)=>{mapRoot.replaceChildren();delete mapRoot.dataset.scheduleCount;if(prefs.map==='hide'&&!explicit)return;const rows=visibleSchedules().filter(s=>dayFilter==='all'||s.day===Number(dayFilter));mapRoot.dataset.scheduleCount=String(rows.length);if(!rows.length)return;const panel=renderRoute(mapRoot,rows,{start:trip.start,scope:trip.scope,weather:false,showList:false,defaultOpen:explicit||prefs.map==='always'});panel.classList.add('period-map');panel.querySelector('summary').textContent='이 일정 지도 보기';};if(master){const plannerBar=add(schedulePanel,'div');plannerBar.className='action-row';schedulePanel.insertBefore(plannerBar,dayList);const guarded=Number.isSafeInteger(trip.scheduleRevision)&&trip.scheduleRevision>=0&&typeof store.applyItineraryChange==='function'&&trip.status!=='여행완료';action(plannerBar,guarded?'순서·시간 조정':'순서·시간 조정 (미리보기)',()=>{if(!leaveAllowed())return;editor.replaceChildren();add(editor,'h3','일정 순서·시간 조정');const context={start:trip.start,end:trip.end,status:trip.status,archived:trip.archived===true,shareEpoch:trip.shareEpoch??0,groupId:trip.groupId};const source=[...schedules,...(loaded.archivedSchedules??[])];const run=async fn=>{if(saving||!active()||selected!==trip.id)throw Error('현재 여행을 확인하세요.');saving=true;try{await fn();if(active()){editor.replaceChildren();try{await select(trip.id);status('서버 저장 완료 · 공유 일정은 별도 갱신');}catch{status('서버 저장 완료 · 화면 갱신 실패 · 다시 저장하지 말고 새로고침하세요.');}}}finally{saving=false;}};mountItineraryPreview(editor,{schedules,snapshotRows:source,initialDay:Number(daySelect.value)||presentation.day||1,dayCount:count,onClose:()=>editor.replaceChildren(),active:()=>active()&&selected===trip.id&&editor.querySelector('.itinerary-preview')!==null,...(guarded?{revision:trip.scheduleRevision,commit:(key,options)=>run(()=>{const {day,...settings}=options,draft=prepareItineraryChange({revision:trip.scheduleRevision,day,rows:source.filter(r=>r.day===day)},settings);return store.applyItineraryChange(trip.id,key,{tripContext:context,draft});}),history:before=>store.listItineraryChanges(trip.id,{before}),undo:(key,originalId,day)=>run(()=>store.undoItineraryChange(trip.id,key,originalId,context,day))}:{})});editor.scrollIntoView({block:'start',behavior:'instant'});});}
  const renderDays=()=>{dayList.replaceChildren();const sorted=orderedSchedules(visibleSchedules()),clock=tripClock(trip,prefs),f=todayFocus(trip,sorted,clock,prefs),focus=new Set(prefs.focus==='on'?[...f.prior,...f.next].map(s=>s.id):[]);const dayNums=dayFilter==='all'?[...new Set([1,...sorted.map(s=>s.day),...Array.from({length:count},(_,i)=>i+1)])].sort((a,b)=>a-b):[Number(dayFilter)];for(const day of dayNums){const block=dayFilter==='all'?add(dayList,'details'):dayList;
   const heading=block===dayList?block:add(block,'summary');
   const dayTitle=add(heading,'h4',day+'일차 · '+tripDay(trip.start,day));
   if(block!==dayList){
    block.className='day-overview';block.dataset.day=String(day);
    block.open=day===f.day;
    const rows=sorted.filter(s=>s.day===day);
    const times=rows.filter(timed).map(s=>s.time);
    add(heading,'small',[rows.length+'건',times.length>1?times[0]+'–'+times.at(-1):times[0],
     rows.length>times.length?'미정 '+(rows.length-times.length)+'건':'',
     prefs.cost==='both'?'예산 '+fmt(rows.reduce((n,r)=>n+Number(r.budget||0),0)):''].filter(Boolean).join(' · '));
    if(prefs.map!=='hide'&&rows.length)phaseLink(block,'pin',day+'일차 지도',()=>{
     if(!switchDay(String(day)))return;reveal(mapRoot.querySelector('details'));
    });
   }
   dayTitle.className='trip-day-heading'+(dayFilter==='all'?'':' visually-compact');for(const {band,rows} of dayGroups(sorted,day,prefs)){const group=add(block,'div');group.className='period-card';group.dataset.band=band;group.dataset.day=String(day);const header=add(group,'div');header.className='period-heading';add(header,'strong',band);if(master)action(header,'일정추가',()=>scheduleEditor(null,{day,time:band==='시간 미정'?'':band==='오후'?'13:00':'09:00'}));const list=add(group,'details');list.open=(rows.length>0&&(dayFilter!=='all'||day!==f.day||rows.some(s=>focus.has(s.id))||day===f.day&&prefs.focus==='off'))||(prefs.nowMarker==='show'&&day===f.day&&(band==='하루 전체'||band===(clock.minute<720?'오전':'오후')));add(list,'summary','일정 '+rows.length+'건');if(!rows.length)add(list,'small','등록된 일정 없음');for(const [i,s] of rows.entries()){
   const a=add(list,'article');a.className='schedule-card';a.dataset.scheduleId=s.id;a.dataset.time=timed(s)?s.time:'';const head=add(a,'div');head.className='schedule-head';const info=add(head,'div');info.className='schedule-info';const timeLabel=add(info,'span',timed(s)?s.time:'시간 미정');timeLabel.className='schedule-time-label';const title=add(info,'strong',s.place);title.title=s.place;title.prepend(categoryIcon('schedule',s.category));const hasMinutes=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0;const timingLabel=[hasMinutes(s.durationMinutes)?'체류 '+Number(s.durationMinutes)+'분':'',hasMinutes(s.manualMins)?'이동 '+Number(s.manualMins)+'분':''].filter(Boolean).join(' · ');if(timingLabel)add(info,'small',timingLabel).className='schedule-duration-label';a.dataset.category=s.category??'';
   if(s.routePlace)add(info,'small',[s.routePlace,s.routeDate,s.routeZone,s.routeWarning,s.arrivalLabel].filter(Boolean).join(' · '));const quick=add(head,'div');quick.className='schedule-actions';const thumb=add(quick,'span');thumb.className='schedule-photo-thumb';if(s.done===true)a.dataset.done='true';if(s.timeFixed)title.prepend('고정 · ');const next=timed(s)?sorted.slice(sorted.findIndex(x=>x.id===s.id)+1).find(t=>t.day===s.day&&timed(t)):null;if(master)action(quick,'일정 수정',()=>scheduleEditor(s));
    const during=presentation.tone==='during';const previous=sorted.slice(0,sorted.findIndex(x=>x.id===s.id)).reverse().find(x=>x.day===s.day&&timed(x));const preview=add(a,'div');preview.className='next-inline';preview.hidden=true;
    let more=null;{more=add(a,'details');more.className='schedule-more';more.open=detailMode;more.dataset.autoFocus='false';add(more,'summary','장소·메모 및 기타 관리');if(master&&store.syncStayFromSchedules&&trip.status!=='여행완료'&&/^stay-(in|out)-[-_a-zA-Z0-9]+$/.test(s.id)){action(more,'연결 숙박 날짜·시간 반영',()=>commitStayLink(loaded.trip,s.id.replace(/^stay-(in|out)-/,''),'in'));}add(more,'strong',s.place).className='schedule-full-title';const routePopup=mountContextPopup(more,{title:'장소·길찾기·날씨',icon:'navigation',short:'지도'});routePopup.host.classList.add('schedule-place-tools');mountScheduleRouteTools(routePopup.body,s,{previous,scope:s.routeScope??trip.scope,start:trip.start,weather:true});add(more,'small',[s.category,scheduleCostLabel(s,expenses,prefs.cost)].filter(Boolean).join(' · ')).className='schedule-detail-cost';if(s.done===true)add(more,'small','방문 완료');if(next){const segment=add(more,'small',segmentLabel(s,next));segment.dataset.segmentTo=next.id;segment.hidden=prefs.segments==='hide'||(prefs.segments==='next'&&next.id!==nextPlannedAt(trip,sorted,clock)?.id);}if(!during&&(master||s.budget>=1))action(more,'이 일정 지출 입력',()=>expenseEditor(null,s));if(s.guideStage&&GUIDES[s.guideStage])add(more,'small','여행 상황: '+GUIDES[s.guideStage].title);if(s.address)add(more,'small',s.address);if(s.phone){const p=add(more,'p');const l=add(p,'a',s.phone);l.href='tel:'+s.phone.replace(/[^0-9+]/g,'');}if(s.memo)add(more,'p',s.memo);if(s.expenseMemo)add(more,'p','지출 메모: '+s.expenseMemo);if(s.alternatives?.length){const candidates=add(more,'details');add(candidates,'summary','대안 장소 · '+s.alternatives.length+'개');for(const [i,alt] of s.alternatives.entries()){const row=add(candidates,'article');add(row,'strong',alt.name+' · '+fmt(alt.budget));if(alt.address)add(row,'small',alt.address);if(alt.memo)add(row,'small',alt.memo);if(master)action(row,'이 장소로 교체',async()=>{if(changed||!leaveAllowed())return;if(s.done||s.timeFixed)throw Error('방문 완료 또는 시간 고정을 먼저 해제하세요.');if(!confirm(s.place+' 일정을 '+alt.name+'(으)로 교체할까요? 기존 일정과 지출·사진·주문은 보관하고 새로운 일정으로 등록합니다. 기존 공유 일정은 별도 갱신해야 합니다.'))return;await store.replaceWithAlternative(trip.id,s.id,i,alt,loaded.trip);try{await api.guests?.syncSchedule?.(trip.id,s.id);}catch{await select(trip.id);status('장소 교체 완료 · 공유 메뉴 갱신 필요');return;}await select(trip.id);status('장소 교체 완료 · 공유 일정 갱신 필요');});}}if(master){action(more,'일정 복사',()=>scheduleEditor(null,{copy:Object.fromEntries(['day','time','place','category','budgetCategory','budget','address','phone','lat','lng','memo','guideStage','durationMinutes','bufferMinutes','kakaoPlaceUrl','destinationId'].map(k=>[k,s[k]]).filter(([,v])=>v!==undefined))}));if(!during)action(more,s.done?'방문 완료 취소':'방문 완료',async()=>{if(changed||!leaveAllowed())return;await store.setScheduleDone(trip.id,s.id,!s.done,loaded.trip);await select(trip.id);});action(more,'일정 삭제(보관)',async()=>{await archiveSchedule(trip.id,s);});}}
    if(more){const toggle=add(quick,'button');toggle.type='button';toggle.className='schedule-expand';const update=()=>{iconButton(toggle,more.open?'collapse':'expand',more.open?'일정 상세 접기':'일정 상세 펼치기');toggle.setAttribute('aria-expanded',String(more.open));};more.classList.add('header-controlled');more.addEventListener('toggle',update);toggle.onclick=()=>{more.dataset.autoFocus='false';more.open=!more.open;update();};update();}const mediaPanel=mountMedia({root:more??a,api,tripId:trip.id,key:s.id,writable:master,error,headerPreview:thumb,photoMode:prefs.photo,active:()=>active()&&selected===trip.id&&a.isConnected});if(during){const bar=add(more,'div');bar.className='quick-travel-actions';more.insertBefore(bar,mediaPanel);const dest=validCoords(s)?s:{...s,place:regionalPlaceQuery(s.place,trip)};const {route}=preferredRoute(null,dest,trip.scope,prefs);const link=add(bar,'a',validCoords(s)?'길찾기':'장소 검색');link.href=route?.url||locationLink(dest,trip.scope);link.target='_blank';link.rel='noopener noreferrer';if(master||s.budget>=1){action(bar,'이 일정 지출 입력',()=>expenseEditor(null,s));}if(api.media&&mediaPanel){action(bar,'사진',()=>{if(more)more.open=true;mediaPanel.open=true;mediaPanel.scrollIntoView({block:'nearest',behavior:'instant'});});}if(master){action(bar,s.done?'완료 취소':'방문 완료',async()=>{if(changed||!leaveAllowed())return;await store.setScheduleDone(trip.id,s.id,!s.done,loaded.trip);await select(trip.id);});}}
   if(['식당','카페/간식'].includes(s.budgetCategory))mountMenu({root:more,api,member:tripMember,tripId:trip.id,schedule:s,roster:roster.filter(m=>inMemberGroup(m,trip.groupId)),error,active:()=>active()&&selected===trip.id});
  }}}updateTimeHighlights(true);};function updateTimeHighlights(initial=false){
 if(!initial&&(writeBusy()||hasEditor()||dayList.querySelector('dialog[open]')))return;
 const clock=tripClock(trip,prefs),f=todayFocus(trip,schedules,clock,prefs),states=todayCardStates(trip,schedules,clock),upcoming=nextPlannedAt(trip,schedules,clock);
 if(presentation.tone==='during'&&prefs.focus==='on'&&prefs.nextCount!=='0'){
  if(crossDay?.dataset.target!==upcoming?.id){
   crossDay?.remove();crossDay=null;
   if(upcoming&&upcoming.day!==presentation.day){
    crossDay=phaseLink(dayBar,'right',upcoming.day+'일차 다음 일정',()=>focusSchedule(trip,upcoming).catch(error));
    crossDay.dataset.target=upcoming.id;
   }
  }
 }
 for(const g of dayList.querySelectorAll('.period-card')){
  const list=g.querySelector(':scope > details');if(!list)continue;const old=list.querySelector(':scope > .tripoh-time-marker');old?.remove();
  const day=Number(g.dataset.day),band=g.dataset.band;
  const showMarker=prefs.nowMarker==='show'&&day===f.day&&(band==='하루 전체'||band===(clock.minute<720?'오전':'오후'));
  const cards=[...list.querySelectorAll(':scope > .schedule-card')];
  if(showMarker){const m=node('div','현재 '+clock.time+' · '+clock.label);m.className='tripoh-time-marker';const later=cards.find(a=>a.dataset.time&&minute({time:a.dataset.time})>clock.minute);if(later)list.insertBefore(m,later);else list.append(m);}
  for(const a of cards){const id=a.dataset.scheduleId,s=schedules.find(x=>x.id===id),kind=states.get(id)??'',prev=a.dataset.smartFocus??'';a.dataset.smartFocus=prefs.focus==='off'?'':f.prior.some(r=>r.id===id)?'prior':f.next.some(r=>r.id===id)?'next':'';
   a.dataset.schedulePhase=prefs.focus==='off'?'':kind;const preview=a.querySelector('.next-inline'),more=a.querySelector('.schedule-more');if(preview&&s){preview.hidden=kind!=='next'||prefs.focus==='off'||prefs.nextCount==='0';if(!preview.hidden){preview.replaceChildren();const remaining=Math.max(0,Number.isFinite(s.routeInstant)?Math.ceil((s.routeInstant-Date.now())/60000):minute(s)-clock.minute);const reminder=upcomingNotice(trip,s,clock,prefs);const line=add(preview,'small',['다음 예정',remaining===0?'예정 시각':remaining+'분 후',s.category,scheduleCostLabel(s,expenses,prefs.cost)].filter(Boolean).join(' · '));line.className='next-inline-info';line.title=line.textContent;if(reminder)line.setAttribute('aria-label',line.textContent+' · '+reminder);const bar=add(preview,'div');bar.className='next-inline-actions';const link=add(bar,'a','장소 연결');iconButton(link,'pin','장소 연결','장소');link.href=locationLink(s,s.routeScope??trip.scope);link.target='_blank';link.rel='noopener noreferrer';action(bar,'길찾기',()=>{more.open=true;more.querySelector('.schedule-place-tools [data-context-trigger]')?.click();const nav=more.querySelector('.schedule-place-tools details');if(nav)nav.open=true;});const weather=more.querySelector('.schedule-place-tools button[data-icon=weather]');if(master||s.budget>=1)action(bar,'다음 일정 지출 입력',()=>expenseEditor(null,s));if(weather)action(bar,'날씨',()=>{more.open=true;more.querySelector('.schedule-place-tools [data-context-trigger]')?.click();weather.click();});}else preview.replaceChildren();}if(kind==='next'&&prev!=='next'&&!preview.hidden)list.open=true;const segment=a.querySelector('[data-segment-to]');if(segment)segment.hidden=prefs.segments==='hide'||(prefs.segments==='next'&&segment.dataset.segmentTo!==upcoming?.id);}
 }
}daySelect.onchange=()=>{if(!leaveAllowed()){daySelect.value=dayFilter;return;}dayFilter=daySelect.value;editor.replaceChildren();renderDays();renderDayMap();};action(dayBar,'전체 펼침',()=>{for(const d of dayList.querySelectorAll('.day-overview,.period-card>details'))d.open=true;});action(dayBar,'전체 접기',()=>{for(const d of dayList.querySelectorAll('.day-overview,.period-card>details'))d.open=false;});renderDays();renderDayMap();function tick(){
   if(!dayList.isConnected||!active()||selected!==trip.id)return;
   if(tripClock(trip,prefs).date!==initialClock.date){
    // Never discard an editor, file selection, active popup or unsaved order on rollover.
    if(writeBusy()||hasEditor()||detail.querySelector('dialog[open],.qty-controls:focus-within,[data-order-dirty=true],[data-offline-sync-panel][open]')||
       [...detail.querySelectorAll('input[type=file]')].some(i=>i.files?.length))return;
    render();return;
   }
   updateTimeHighlights();
  }
  const timelineTimer=setInterval(tick,60000);
  document.addEventListener('visibilitychange',tick);
  window.addEventListener('pageshow',tick);
  stopClock=()=>{
   clearInterval(timelineTimer);document.removeEventListener('visibilitychange',tick);
   window.removeEventListener('pageshow',tick);
  };
  const ledgerHeader=add(ledgerPanel,'div');ledgerHeader.className='panel-heading';ledgerHeader.setAttribute('aria-label','가계부 조작');if(master||schedules.some(s=>s.budget>=1))action(ledgerHeader,'지출 입력',()=>expenseEditor());ledgerHeader.hidden=!ledgerHeader.childElementCount;const ledgerTabs=add(ledgerPanel,'div');ledgerTabs.className='sub-tabs';const expenseList=add(ledgerPanel,'div');expenseList.dataset.subview='expenses';const budgetList=add(ledgerPanel,'div');budgetList.dataset.subview='budget';const stats=add(ledgerPanel,'div');stats.dataset.subview='stats';const combined=add(stats,'div'),scope=add(stats,'p'),legacyStats=add(stats,'div'),legacySettlement=add(stats,'div'),legacyCards=new Map();scope.hidden=true;legacySettlement.hidden=!!api.accounting;renderLedger(legacyStats,schedules,expenses,CATEGORIES,trip,{showPerPerson:prefs.perPerson==='show'});renderSettlement(legacySettlement,trip,schedules,expenses,CATEGORIES);const accountingPanel=api.accounting?mountGroupAccountingPanel(expenseList,{api:api.accounting,trip,member,roster:roster.filter(m=>m.active===true&&inMemberGroup(m,trip.groupId)),masterParticipates:tripMember.masterParticipates,readOnly:trip.status==='여행완료'||trip.archived===true,fxMode:prefs.fx,active:()=>active()&&selected===trip.id,onReopened:refresh,allowFinalization:true,offlineScope,onLedger:({state,config,data,closure,totals:v})=>{if(!combined.isConnected||!active()||selected!==trip.id)return;wrap?.ledger({state,closure,totals:v});updateDashboardLedger(state,closure,v);combined.replaceChildren();for(const card of legacyCards.values())card.querySelector('.ledger-color-tags')?.remove();scope.hidden=state==='inactive';legacySettlement.hidden=state!=='inactive';const legacyOnly=state!=='inactive';summary.children[1].querySelector('small').textContent=legacyOnly?'기존 지출':'지출';summary.children[2].querySelector('small').textContent=legacyOnly?'기존 기준 잔액':'잔액';pure.textContent=(legacyOnly?'기존 원본 순수 여행비용 ':'순수 여행비용 ')+fmt(sum.pureActual);scope.textContent=state==='inactive'?'':'아래 항목별 예산·지출 통계는 기존 지출 원본 기준입니다. 신규 공동 장부는 위 통합 합계에서만 반영합니다.';if(state==='inactive')return;if(state!=='ready'){add(combined,'p',state==='restricted'?'공동 장부 조회 권한이 없습니다.':state==='error'?'공동 장부 확인 실패 · 가계부를 다시 확인하세요.':'공동 장부 확인 중');return;}add(combined,'h3','통합 지출 요약');for(const [label,value] of [['기존 지출 원본',v.original],['추가 확정 공동 장부 지출',v.additional],['전체 기록 지출',v.combined],['공동 부담 비용',v.common],['공금 개인사용',v.personalFund]])add(combined,'p',label+' '+fmt(value));add(combined,'small','회비·송금 및 본인 전용 개인 가계부는 합산하지 않습니다. 기존 정산 제외 지출도 기존 원본 합계에는 포함됩니다.');if(v.unclassified||v.pending||v.estimated)add(combined,'small','미분류 '+v.unclassified+'건 · 대납 확인 대기 '+v.pending+'건 · 카드 청구액 미확정 '+v.estimated+'건 · 잠정 결과');const map=new Map(data.classifications.map(c=>[c.sourceId,c])),source=new Map(data.legacyExpenses.map(e=>[e.id,e])),name=id=>config.labels?.[id]??(id==='master'?'마스터':'정산 담당자');for(const [id,card] of legacyCards){const e=source.get(id),c=map.get(id);if(!e||e.archived||e.amount!==Number(card.dataset.amount)){mountLedgerTags(card,[{tone:'neutral',label:'새로고침 필요'}]);continue;}mountLedgerTags(card,expenseTags(c?.kind,{...c,name}));}}}):null;if(presentation.tone==='review'&&accountingPanel){
   phaseLink(wrap.actions,'wallet','참여자별 정산',()=>{
    if(!leaveAllowed())return;
    editor.replaceChildren();ledgerTab='expenses';showLedger();showTab('ledger');reveal(accountingPanel.sharedSection);
   });
   void accountingPanel.loadLedgerSummary();
  }
  const ledgerButtons={};for(const [k,label] of [['expenses','지출내역'],['budget','예산목록'],['stats','통계·정산']])ledgerButtons[k]=action(ledgerTabs,label,()=>{if(k===ledgerTab||!leaveAllowed())return;editor.replaceChildren();ledgerTab=k;showLedger();});function showLedger(){expenseList.hidden=ledgerTab!=='expenses';stats.hidden=ledgerTab!=='stats';budgetList.hidden=ledgerTab!=='budget';for(const k of Object.keys(ledgerButtons))ledgerButtons[k].setAttribute('aria-current',String(k===ledgerTab));}showLedger();
  const ledgerZero=(parent,rows)=>{const l=add(parent,'label');const z=add(l,'input');z.type='checkbox';l.append(document.createTextNode(' 0원 금액 포함 전체보기'));z.onchange=()=>{for(const a of rows)a.hidden=!z.checked;};return z;};const zeroBudget=[],zeroExpenses=[];ledgerZero(budgetList,zeroBudget);ledgerZero(expenseList,zeroExpenses);const budgetGroups=new Map();for(const p of orderedSchedules(schedules)){let g=budgetGroups.get(p.day);if(!g){g=add(budgetList,'details');g.open=true;add(g,'summary',p.day+'일차 · '+tripDay(trip.start,p.day)+' · '+fmt(schedules.filter(x=>x.day===p.day).reduce((v,x)=>v+Number(x.budget||0),0)));budgetGroups.set(p.day,g);}const a=add(g,'details');add(a,'summary',p.time+' '+p.place+' · '+fmt(p.budget)).prepend(categoryIcon('ledger',p.budgetCategory));add(a,'small',p.budgetCategory);if(p.expenseMemo)add(a,'p',p.expenseMemo);if(master)action(a,'일정 수정',()=>scheduleEditor(p));if(master||p.budget>=1)action(a,'이 일정 지출 입력',()=>expenseEditor(null,p));if(!p.budget){a.hidden=true;zeroBudget.push(a);}}
  let lastStage=null;const expenseById=new Map([...schedules,...loaded.archivedSchedules].map(s=>[s.id,s]));for(const e of sortExpenses(expenses,expenseById,trip.start)){if(lastStage!==e.stage){add(expenseList,'h4',e.stage||'시기 미정');lastStage=e.stage;}const a=add(expenseList,'details');a.className='expense-card';if(facts.reviewIds.has(e.id))a.dataset.review='true';if(!e.amount){a.hidden=true;zeroExpenses.push(a);}const heading=add(a,'summary',e.place+' · '+expenseDisplay(e,prefs.currency));heading.prepend(categoryIcon('ledger',e.cat));heading.dataset.amount=String(e.amount);legacyCards.set(e.id,heading);appendExpenseFxDetails(a,e,prefs.currency);add(a,'small',expenseWhen(e,expenseById,trip.start).label);add(a,'small',e.stage+' · '+e.cat);if(e.payer)add(a,'small','결제자: '+e.payer);if(e.address)add(a,'small',e.address);if(e.phone){const p=add(a,'p');const link=add(p,'a',e.phone);link.href='tel:'+e.phone.replace(/[^0-9+]/g,'');}if(e.memo)add(a,'p',e.memo);if(master||(e.authorMemberId===member.memberId&&schedules.some(s=>s.id===e.scheduleId&&s.budget>=1)))action(a,'지출 수정',()=>expenseEditor(e));
   if(master)action(a,'지출 삭제(보관)',async()=>{if(!confirm('이 지출을 보관할까요? 활성 비용 합계에서 제외되며 영수증 원본은 보존됩니다. 공개 자료는 별도로 갱신해야 합니다.'))return;await store.archiveRecord(trip.id,e.id,'expenses',true,loaded.trip);await select(trip.id);});
   if(master||e.authorMemberId===member.memberId)mountMedia({root:a,api,tripId:trip.id,key:e.id,receipt:true,writable:master||schedules.some(s=>s.id===e.scheduleId&&s.budget>=1&&s.budgetCategory===e.cat),error,active:()=>active()&&selected===trip.id});}
  if(presentation.tone==='review'&&facts.reviewIds.size){
   const check=add(expenseList,'label'),toggle=add(check,'input');toggle.type='checkbox';
   check.append(document.createTextNode('확인할 지출만 보기 · '+facts.reviewIds.size+'건'));
   const zeros=expenseList.querySelector(':scope > label > input[type=checkbox]');
   expenseList.insertBefore(check,expenseList.querySelector('.expense-card'));
   toggle.onchange=()=>{
    zeros.disabled=toggle.checked;
    for(const card of expenseList.querySelectorAll('.expense-card'))card.hidden=toggle.checked?!card.dataset.review:!zeros.checked&&zeroExpenses.includes(card);
   };
  }
  const extraNav=add(extrasPanel,'div');extraNav.className='sub-tabs';const extraSections={},extraButtons={};for(const [key,label] of [['notices','공지'],['checks','준비물'],['cars','차량']]){extraSections[key]=add(extrasPanel,'div');extraSections[key].dataset.subview=key;extraButtons[key]=action(extraNav,label,()=>{if(key===extrasTab||!leaveAllowed())return;for(const d of extraSections[extrasTab].querySelectorAll('details[open]'))d.open=false;editor.replaceChildren();extrasTab=key;showExtras();});}  extraSections.checks.append(utilities);const travelGuide=detail.querySelector('.travel-guide');if(travelGuide)extraSections.checks.prepend(travelGuide);utilities.hidden=false;mountServiceSummaries(extraSections.cars,(loaded.serviceSummaries??[]).filter(x=>x.kind==='transport'));
  function showExtras(){for(const k of Object.keys(extraButtons)){extraSections[k].hidden=k!==extrasTab;extraButtons[k].setAttribute('aria-current',String(k===extrasTab));}}showExtras();revealSync=()=>{if(!leaveAllowed())return;editor.replaceChildren();extrasTab='checks';showExtras();showTab('extras');reveal(outbox);};
  renderExtras({root:extrasPanel,sections:extraSections,tripId:trip.id,data:loaded.extras,api,member:tripMember,roster:roster.filter(m=>inMemberGroup(m,trip.groupId)),reload:()=>select(trip.id),error,active:()=>active()&&selected===trip.id});
  extraSections.orders=panels.orders;const food=orderCandidates;add(extraSections.orders,'h3','식당·카페 메뉴 주문');if(!food.length)add(extraSections.orders,'small','등록된 식당·카페 일정 없음');else if(!api.menus)add(extraSections.orders,'small','주문 자료 조회 기능을 사용할 수 없습니다.');if(food.length&&api.menus){for(const s of orderedSchedules(food)){const a=add(extraSections.orders,'article');add(a,'strong',s.day+'일차 '+s.time+' · '+s.place);mountMenu({root:a,api,member:tripMember,tripId:trip.id,schedule:s,roster:roster.filter(m=>inMemberGroup(m,trip.groupId)),error,active:()=>active()&&selected===trip.id});}}
  if(master){const saved=add(detail.querySelector('.manage-actions')??detail,'details');saved.className='archive-recovery';add(saved,'summary','보관된 일정·지출 복구');for(const [kind,rows] of [['schedules',loaded.archivedSchedules],['expenses',loaded.archivedExpenses]])for(const x of rows){const a=add(saved,'article');add(a,'strong',x.place);add(a,'small',kind==='schedules'?tripDay(trip.start,x.day)+' '+x.time+' · '+fmt(x.budget):fmt(x.amount));if(api.media)mountMedia({root:a,api,tripId:trip.id,key:x.id,receipt:kind==='expenses',writable:false,error,active:()=>active()&&selected===trip.id&&a.isConnected});if(kind==='schedules'&&api.menus&&['식당','카페/간식'].includes(x.budgetCategory))mountMenu({root:a,api,member:tripMember,tripId:trip.id,schedule:x,roster,error,active:()=>active()&&selected===trip.id&&a.isConnected,readOnly:true});action(a,'복구',async()=>{await store.archiveRecord(trip.id,x.id,kind,false,loaded.trip);await select(trip.id);});}}
  showTab(viewTab);
 }
 async function select(t,{initialView='dashboard'}={}){if(t!==selected){submenuTarget='';viewTab=initialView;dayFilter='auto';ledgerTab='expenses';extrasTab='notices';}homeSeq++;setFocus(!!t);endWatch();syncText.textContent='서버 자료 확인 중';selected=t;const stamp=++seq;loaded=null;detail.replaceChildren();editor.replaceChildren();if(!t||!active())return;add(detail,'p','서버에서 여행 자료 조회 중');try{const [v,extras]=await Promise.all([store.getTrip(t),api.extras.load(t)]);if(active()&&seq===stamp){if(v.trip.archived===true){detail.replaceChildren();add(detail,'p','보관된 여행입니다.');return;}lastEntered=t;loaded={...v,coreReadConfirmed:true,schedules:v.schedules.filter(x=>x.archived!==true),expenses:v.expenses.filter(x=>x.archived!==true),archivedSchedules:v.schedules.filter(x=>x.archived===true),archivedExpenses:v.expenses.filter(x=>x.archived===true),extras};render();syncText.textContent='서버 자료 조회 완료 · 변경 감지 중';sync.hidden=true;stopWatch=store.watchCore(t,v,()=>{if(active()&&seq===stamp)markChanged();},e=>{if(!active()||seq!==stamp)return;if(e.code==='permission-denied'){if(!master){recoverMemberAccess();return;}void offlinePrepare?.invalidate();endWatch();loaded=null;detail.replaceChildren();editor.replaceChildren();sync.hidden=false;syncText.textContent='접근 권한을 다시 확인하세요.';const target=tripList.find(x=>x.id===t);if(master&&target)mountPermanentDelete(detail,target);}else{markChanged();syncText.textContent='서버 연결 확인 필요 · 새로고침하세요.';}});}}catch(e){if(active()&&seq===stamp){if(!master&&e.code==='permission-denied'){recoverMemberAccess();return;}detail.replaceChildren();const target=tripList.find(x=>x.id===t);if(master&&target)mountPermanentDelete(detail,target);error(e);}throw e;}}
 function renderArchived(rows){
  archiveBar.replaceChildren();if(!master){archiveBar.hidden=true;return;}
  const archived=rows.filter(x=>x.archived===true);
  const head=add(archiveBar,'div');head.className='home-section-heading home-archive-heading';add(head,'h3','보관 여행 · '+archived.length+'건');
  const d=add(archiveBar,'details');d.className='home-archive-items';add(d,'summary','보관된 여행 복구');
  if(!archived.length)add(d,'p','보관된 여행이 없습니다.');
  for(const t of archived){const a=add(d,'article');a.className='home-archive-row';add(a,'strong',t.name);action(a,'복구',async()=>{await store.archiveTrip(t.id,false);await refresh();});mountPermanentDelete(a,t,{archived:true});}
 }
 async function refresh(){if(!active())return;const stamp=++refreshSeq;let rows,gs,rs;try{[rows,gs,rs]=await Promise.all([store.listTrips(),api.groups?api.groups():Promise.resolve([]),master?api.list():Promise.resolve([])]);}catch(e){if(!active()||stamp!==refreshSeq)return;if(!master)clearMemberView();throw e;}if(!active()||stamp!==refreshSeq)return;cardPlans.clear();coverReads.clear();routeSearch.clear();searchEpoch++;tripList=rows.filter(x=>x.archived!==true);groups=gs;group.hidden=!master&&groups.length<2;if(!master&&api.groups)onGroups(gs.length);roster=rs;renderArchived(rows);function fill(select,items){const old=select.value;select.replaceChildren();for(const [val,label] of items){const o=add(select,'option',label);o.value=val;}if(items.some(x=>x[0]===old))select.value=old;}
 fill(year,[['all','모든 연도'],...[...new Set(tripList.map(t=>String(t.start).slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort().reverse().map(y=>[y,y+'년'])]);fill(group,[['all','모든 그룹'],...groups.map(g=>[g.id,g.name])]);if(startupPending){startupPending=false;const t=readPreferences().startScreen==='list'?null:briefingTrip(visibleTrips(),tripToday);if(t&&!selected){renderCards();await select(t.id);return;}}await applyFilters();}
 async function focusSchedule(t,s){const reuse=selected===t.id&&loaded?.trip.id===t.id&&!changed&&!hasEditor()&&!writeBusy()&&!!detail.querySelector('[aria-label="일정 일차 선택"]');if(!leaveAllowed())return;if(reuse){if(viewTab!=='schedule'||submenuTarget){submenuTarget='';const menu=[...detail.querySelectorAll('.dashboard-menu button')].find(b=>b.getAttribute('aria-label')?.startsWith('여행일정')||b.textContent.startsWith('여행일정'));if(menu)menu.click();else detail.querySelector('.focus-tabs button[data-tone="schedule"]')?.click();}}else{viewTab='schedule';await select(t.id,{initialView:'schedule'});}if(!active()||loaded?.trip.id!==t.id||viewTab!=='schedule')return;const day=detail.querySelector('[aria-label="일정 일차 선택"]');if(!day)return;const target=String(s.day);if(day.value!==target){day.value=target;if(!day.value){day.value=dayFilter;return;}day.dispatchEvent(new Event('change'));}const card=[...detail.querySelectorAll('[data-schedule-id]')].find(x=>x.dataset.scheduleId===s.id);if(!card)return;const period=card.closest('.period-card>details');if(period)period.open=true;const more=card.querySelector('.schedule-more');if(more)more.open=true;card.scrollIntoView({block:'start',behavior:'instant'});card.tabIndex=-1;card.focus({preventScroll:true});}
 async function renderBriefing(){homeSeq++;briefing.replaceChildren();briefing.hidden=true;}
 function tripToday(t){return tripClock(t,readPreferences()).date;}
 function visibleTrips(){const q=search.value.trim().toLocaleLowerCase('ko-KR');return sortVisibleTrips(filterTrips(tripList,{scope:filter.value,year:year.value,group:group.value})
  .filter(t=>state.value==='all'||displayStatus(t,tripToday(t))===state.value).filter(t=>!q||[t.name,t.region,displayRegion(t.region),t.area,t.country,groups.find(g=>g.id===t.groupId)?.name,routeSearch.get(t.id)].some(s=>String(s??'').toLocaleLowerCase('ko-KR').includes(q))),readPreferences(),tripToday);}
 let homeDates='',fullTripList=false;
 function openFullTripList(scope){if(!leaveAllowed())return;fullTripList=true;filter.value=scope;search.value='';year.value='all';state.value='all';editor.replaceChildren();renderCards();root.scrollIntoView({block:'start'});}
 function closeFullTripList(){if(!leaveAllowed())return;fullTripList=false;filter.value='all';search.value='';year.value='all';state.value='all';renderCards();root.scrollIntoView({block:'start'});}
 function listDates(){const prefs=readPreferences();return tripList.map(t=>tripClock(t,prefs).date).join('|');}
 function refreshHomeDate(){
  if(!active()||selected||!tripList.length||document.hidden||hasEditor()||writeBusy())return;
  if(homeDates!==listDates()){renderCards();void renderBriefing().catch(error);}
 }
 const homeTimer=setInterval(refreshHomeDate,60000);
 document.addEventListener('visibilitychange',refreshHomeDate);
 function renderCards(){homeDates=listDates();const visible=visibleTrips(),preferred=visible.find(t=>t.id===selected||t.id===lastEntered)?.id??briefingTrip(visible,tripToday)?.id??visible.find(t=>t.status!=='여행완료')?.id??visible[0]?.id;picker.replaceChildren();const empty=add(picker,'option','여행 선택');empty.value='';cards.replaceChildren();heading.textContent=fullTripList?'전체 여행 목록 · '+visible.length+'건':'여행 목록';filters.hidden=!fullTripList;grouping.hidden=!fullTripList;archiveBar.hidden=!master||!fullTripList;if(fullTripList)action(cards,'← 여행 요약',closeFullTripList);if(!visible.length&&fullTripList){add(cards,'p','해당 조건의 여행이 없습니다.');return;}
  if(!fullTripList){const sections=homeTripSections(visible,tripToday);
  const overview=add(cards,'section');overview.className='home-trip-overview';
  for(const [name,items] of [['다가오는 여행 · 최근 완료 여행',[sections.upcoming,sections.completed]],['최근 여행',sections.recent],['국내 · 해외 여행',[...sections.domestic,...sections.overseas]]]){
   const section=add(overview,'section');section.className='home-trip-section';const featured=name==='다가오는 여행 · 최근 완료 여행';section.dataset.featured=String(featured);add(section,'h3',name);
   const list=add(section,'div');list.className='home-trip-items';
   for(const [i,t] of items.entries()){
    if(!t){if(featured){const empty=add(list,'div');empty.className='home-feature-empty';add(empty,'strong',i?'최근 완료 여행':'다가오는 여행');add(empty,'small','해당 여행 없음');}continue;}
    const b=action(list,'',async()=>{if(!leaveAllowed())return;viewTab='dashboard';await select(t.id);root.scrollIntoView({block:'start'});});b.className='home-trip-preview';b.dataset.previewTrip=t.id;
    const title=add(b,'span');title.className='home-preview-title';add(title,'strong',t.name);const tag=add(title,'small',displayTripStatus(t,tripToday(t)));tag.className='trip-status';tag.dataset.status=displayStatus(t,tripToday(t));
    const cover=add(b,'span');cover.className='home-preview-cover';mountCover(cover,emptyPlan(),{trip:t});bindCoverEdit(cover,t);
    if((t.route&&store.getRoute)||api.media?.getCover){(t.route&&store.getRoute?cardPlan(t):Promise.resolve(emptyPlan())).then(async plan=>{if(!active()||!b.isConnected)return;mountCover(cover,plan,{trip:t});const photo=await tripCoverPhoto(t);if(photo&&active()&&b.isConnected)mountCover(cover,plan,{trip:t,photo});}).catch(()=>{cover.title='기본 대표사진';});}
    const dates=add(b,'small',String(t.start).slice(2).replaceAll('-','.')+'~'+String(t.end).slice(2).replaceAll('-','.'));dates.className='home-preview-dates';
    const region=add(b,'small',[displayRegion(t.region)||t.area||t.country,groups.find(g=>g.id===t.groupId)?.name].filter(Boolean).join(' · '));region.className='home-preview-region';
    if(featured)b.dataset.featureSlot=i?'completed':'upcoming';
   }
   if(!featured&&!items.some(Boolean))add(list,'small','해당 여행 없음');
  }
  const links=add(overview,'div');links.className='action-row';for(const [scope,label] of [['all','시간순 전체보기'],['domestic','국내 전체보기'],['overseas','해외 전체보기']])action(links,label,()=>openFullTripList(scope));return;}
  // The home toolbar already displays the full-list heading.
  const folders=new Map();for(const t of visible){const key=grouping.value==='region'?((['domestic','kr'].includes(t.scope)?'국내':'해외')+' · '+(displayRegion(t.region)||t.area||t.country||'기타')):String(t.start||'').slice(0,4)+'년';if(!folders.has(key))folders.set(key,[]);folders.get(key).push(t);}
  for(const [name,rows] of folders){const folder=add(cards,'details');folder.className='trip-folder';folder.open=folders.size===1||rows.some(t=>t.id===preferred);add(folder,'summary',name+' · '+rows.length+'건');for(const t of rows){const o=add(picker,'option',t.name);o.value=t.id;const card=add(folder,'article');card.className='trip-card';card.dataset.tripId=t.id;
   const cover=add(card,'div');cover.className='trip-card-cover';mountCover(cover,emptyPlan(),{trip:t});bindCoverEdit(cover,t);
   if((t.route&&store.getRoute)||api.media?.getCover){
    const load=()=>{if(!folder.open)return;folder.removeEventListener('toggle',load);
     (t.route&&store.getRoute?cardPlan(t):Promise.resolve(emptyPlan())).then(async plan=>{
      if(!active()||!card.isConnected)return;
      mountCover(cover,plan,{trip:t});
      const photo=await tripCoverPhoto(t);
      if(photo&&active()&&card.isConnected)mountCover(cover,plan,{trip:t,photo});
     }).catch(()=>{cover.title='경로를 확인할 수 없어 기본 이미지를 표시합니다.';});
    };folder.addEventListener('toggle',load);load();
   }const body=add(card,'div');body.className='trip-card-content';const first=add(body,'div');first.className='trip-card-line';add(first,'strong',t.name);const label=add(first,'span',displayTripStatus(t,tripToday(t)));label.className='trip-status';label.dataset.status=displayStatus(t,tripToday(t));card.dataset.scope=['domestic','kr'].includes(t.scope)?'domestic':'overseas';const second=add(body,'div');second.className='trip-card-line';add(second,'small',[groups.find(g=>g.id===t.groupId)?.name,displayRegion(t.region)||t.area||t.country||''].filter(Boolean).join(' · '));const dates=add(body,'div');dates.className='trip-card-dates';add(dates,'small',tripDay(t.start,1)+' ~ '+tripDay(t.end,1));if(readPreferences().countdown==='show'){const d=countdownLabel(t,tripClock(t,readPreferences()).date);if(d)add(second,'small',d);}body.insertBefore(dates,second);dates.firstElementChild.textContent=String(t.start).slice(2).replaceAll('-','.')+'~'+String(t.end).slice(2).replaceAll('-','.');Object.assign(dates.style,{whiteSpace:'normal',overflow:'visible'});Object.assign(card.style,{gridTemplateColumns:'56px minmax(0,1fr)',alignItems:'center'});Object.assign(cover.style,{width:'56px',height:'42px',minHeight:'0',maxHeight:'42px',aspectRatio:'4 / 3',overflow:'hidden'});const bottom=add(body,'div');bottom.className='trip-card-bottom';const actions=add(bottom,'div');actions.className='action-row';const enter=action(actions,t.status==='여행완료'?'최종통계':'입장',async()=>{if(!leaveAllowed())return;viewTab='dashboard';await select(t.id);root.scrollIntoView({block:'start'});});card.addEventListener('click',e=>{if(e.defaultPrevented||e.target.closest('button,a,input,select,textarea,summary,label,[role="button"]'))return;if(window.getSelection()?.toString())return;enter.click();});enter.dataset.enterTrip=t.id;if(t.status!=='여행완료')iconButton(enter,'right','입장');if(master){const management=add(bottom,'details');add(management,'summary','관리');const manageActions=add(management,'div');manageActions.className='action-row';if(t.status==='여행완료'){action(manageActions,'일정재수정',async()=>{if(!leaveAllowed()||!confirm('완료 상태를 해제할까요?'))return;await store.setCompleted(t.id,false);await refresh();});}else{action(manageActions,'수정',()=>{if(leaveAllowed())tripEditor(t);});const archive=action(manageActions,'삭제',async()=>{if(!leaveAllowed()||!confirm('이 여행을 보관함으로 이동할까요?')||!confirm('다시 확인합니다. 원본은 보존되며 기존 공유 링크는 차단됩니다.'))return;await store.archiveTrip(t.id,true);editor.replaceChildren();await refresh();});archive.classList.add('danger');archive.textContent='보관';archive.setAttribute('aria-label','여행 보관');archive.title='여행 보관 · 원본 유지';}}}}
  picker.value=selected;}
 async function applyFilters(){renderCards();if(selected&&visibleTrips().some(t=>t.id===selected)){await select(selected);}else{await select('');setFocus(false);syncText.textContent='여행 목록 조회 완료';await renderBriefing();}}
 for(const f of [filter,year,state,group,grouping]){let prior=f.value;f.onfocus=()=>{prior=f.value;};f.onchange=()=>{if(!leaveAllowed()){f.value=prior;return;}prior=f.value;editor.replaceChildren();renderCards();if(f===group)renderBriefing().catch(error);};}
 action(listBar,'새로고침',confirmRefresh);if(master)iconButton(action(listBar,'새 여행 등록',()=>{if(!groups.length)throw Error('회원관리에서 그룹을 먼저 생성하세요.');tripEditor();}),'plus','새 여행 등록');
 return {refresh,pauseConvenience(){releaseWake();},applyPreferences(){if(!active())return;if(!loaded){renderCards();return;}if(writeBusy()||hasEditor()){status('입력 내용을 보존했습니다. 여행을 다시 열면 개인 설정이 적용됩니다.');return;}render();},selectedTrip:()=>selected,lastTrip:()=>lastEntered,canLeave:leaveAllowed,clear(){stopClock();clearInterval(homeTimer);document.removeEventListener('visibilitychange',refreshHomeDate);travelCopy.clear();rateDefaults.clear();releaseWake();window.removeEventListener('beforeunload',beforeUnload);endWatch();alive=false;seq++;homeSeq++;refreshSeq++;loaded=null;tripList=[];groups=[];roster=[];root.replaceChildren();},async exportCore(){if(!active()||!selected||!master)throw Error('여행을 선택하세요.');const t=selected,[v,extras]=await Promise.all([store.getTrip(t),api.extras.load(t)]);if(!active()||t!==selected)throw Error('여행 선택 변경됨');return {format:'tripoh-core-export',schema:1,complete:false,exportedAt:new Date().toISOString(),excludes:['personalChecks','photos','receipts','menus','orders','members','shareRegistry','sharedTrips'],state:{trips:[v.trip],...(v.plan?{plan:v.plan}:{}),schedules:v.schedules.map(s=>({...s,tripId:t})),expenses:v.expenses.map(e=>({...e,tripId:t})),notices:extras.notices.map(n=>({...n,tripId:t})),checkCategories:extras.checks.map(c=>({...c,tripId:t})),cars:extras.cars.map(c=>({...c,tripId:t}))}};},async shareSource(t=selected){if(!active()||!t||!master)throw Error('공유할 여행을 선택하세요.');const [v,extra]=await Promise.all([store.getTrip(t),api.extras.load(t)]);if(!active()||v.trip.id!==t)throw Error('여행 선택 변경됨');if(v.trip.archived===true)throw Error('보관된 여행은 공유할 수 없습니다.');return {trips:[v.trip],...(v.plan?{publicRoute:routeText(v.plan,{publicOnly:true})}:{}),schedules:v.schedules.filter(x=>x.archived!==true).map(s=>({...s,tripId:t})),expenses:v.expenses.filter(x=>x.archived!==true).map(e=>({...e,tripId:t})),notices:extra.notices.map(n=>({...n,tripId:t}))};}};
}

