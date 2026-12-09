import {filterTrips,tripDay,timeBand,statusLabel,expenseSeed} from './travel-home.mjs';
import {renderLedger} from './ledger-stats.mjs';
import {mapProvider,mountKakaoPicker} from './map-provider.mjs';
import {renderRoute} from './route-weather.mjs';
import {mountMenu,mountMedia} from './menu-media-ui.mjs';
import {renderExtras} from './extras-ui.mjs';
// V27 minimal server-backed travel UI. No local demo fallback. All writes use the V26 repository.
export const CATEGORIES=['식당','카페/간식','장보기','교통비','숙박비','관광비/입장료','통신/보험비','기념품','쇼핑','지인 선물비용','타인 물건 구입비용','기타비용'];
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
export function mountTravel(root,api,member,{status,isCurrent,onPanel=()=>{}}){
 const master=member.role==='master', store=api.travel;
 let alive=true,seq=0,selected='',loaded=null,tripList=[],groups=[],roster=[],stopWatch=null,changed=false,viewTab='schedule';
 const active=()=>alive&&isCurrent();
 const error=e=>{if(active())status(e?.message??String(e));};
 const home=add(root,'div');home.className='trip-home';const heading=add(home,'h3','내 여행 일정 목록');const homeInfo=add(home,'small','여행을 선택하면 해당 여행 전용 화면으로 이동합니다.');const filters=add(home,'details');filters.className='trip-filters';add(filters,'summary','국내·해외 / 연도 / 상태 / 그룹 필터');const filter=add(filters,'select');filter.setAttribute('aria-label','국내 해외 필터');for(const [v,l] of [['all','전체 여행'],['domestic','국내 여행'],['overseas','해외 여행']]){const o=add(filter,'option',l);o.value=v;}const year=add(filters,'select'),state=add(filters,'select'),group=add(filters,'select');year.setAttribute('aria-label','여행 연도');state.setAttribute('aria-label','여행 상태');group.setAttribute('aria-label','여행 그룹');group.hidden=!master;for(const [val,label] of [['all','모든 상태'],['계획중','계획 중'],['여행중','여행 중'],['완료 대기중','완료 대기 중'],['여행완료','여행 완료']]){const o=add(state,'option',label);o.value=val;}const picker=add(filters,'select');picker.hidden=true;picker.setAttribute('aria-label','여행 선택');const grouping=add(home,'select');grouping.setAttribute('aria-label','여행 목록 분류');for(const [value,label] of [['year','연도별 여행'],['region','국내·해외 지역별 여행']]){const o=add(grouping,'option',label);o.value=value;}const cards=add(home,'div');cards.className='trip-cards';
 const listBar=add(home,'div'),archiveBar=add(home,'div'),sync=add(root,'div'),editor=add(root,'div'),detail=add(root,'div');const back=add(root,'nav');back.className='focus-back';back.setAttribute('aria-label','여행 목록으로 돌아가기');back.hidden=true;root.insertBefore(back,sync);const backButton=add(back,'button','← 여행 목록');backButton.type='button';listBar.className='action-row';sync.className='sync-strip';editor.className='trip-editor';detail.className='trip-detail';
 const syncText=add(sync,'small','서버 자료 확인 전');const syncRefresh=add(sync,'button','변경 내용 새로고침');syncRefresh.type='button';syncRefresh.hidden=true;
 function setFocus(on){root.dataset.focused=String(on);home.hidden=on;detail.hidden=!on;back.hidden=!on;sync.hidden=!on;}setFocus(false);
 function endWatch(){stopWatch?.();stopWatch=null;changed=false;syncRefresh.hidden=true;}
 const hasEditor=()=>!!editor.querySelector('form')||!!detail.querySelector('details[open] form');
 let saving=false;function leaveAllowed(){if(saving){status('저장 중입니다. 저장 응답을 확인하세요.');return false;}return !hasEditor()||confirm('저장하지 않은 입력 내용을 잃을 수 있습니다. 이동할까요?');}
 function goHome(){if(!leaveAllowed())return;endWatch();seq++;selected='';loaded=null;viewTab='schedule';editor.replaceChildren();detail.replaceChildren();setFocus(false);renderCards();status('여행 목록');root.scrollIntoView({block:'start'});}
 backButton.onclick=goHome;
 async function confirmRefresh(){if(hasEditor()&&!confirm('입력 중인 내용이 저장되지 않을 수 있습니다. 새로고침할까요?'))return;await refresh();}
 syncRefresh.onclick=()=>confirmRefresh().catch(error);
 function markChanged(){changed=true;syncText.textContent='서버에서 변경된 기록이 있습니다. 입력 중인 자료는 그대로 유지됩니다.';syncRefresh.hidden=false;}

 function action(p,label,fn){const b=add(p,'button',label);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){error(e)}finally{b.disabled=false;}};return b;}
 function field(form,label,name,value='',choices=null,type='text',required=true){
  const l=add(form,'label',label);const el=node(choices?'select':'input');el.name=name;el.required=required;
  if(choices){for(const o of options(choices)){const a=node('option',o.label);a.value=o.value;el.append(a);}if(value!==''&&!Array.from(el.options).some(o=>o.value===String(value))){const a=node('option',String(value));a.value=value;el.append(a);}}
  else{el.type=type;if(type==='number')el.step='1';}
  el.value=String(value??'');l.append(el);return el;
 }
 function formFor(title,fields,submit){
  if(hasEditor()&&editor.querySelector('form')&&!confirm('현재 입력을 취소하고 다른 입력 화면을 열까요?'))return null;editor.replaceChildren();add(editor,'h3',title);const f=add(editor,'form');const controls=fields(f);const save=add(f,'button','저장');save.type='submit';
  action(f,'취소',()=>{if(!saving)editor.replaceChildren();});
  f.onsubmit=async e=>{e.preventDefault();if(saving)return;saving=true;save.disabled=true;try{if(!active())return;if(changed)throw Error('서버 변경이 감지되었습니다. 입력 내용을 확인한 뒤 새로고침하고 다시 수정하세요.');await submit(Object.fromEntries(new FormData(f)),controls);if(!active())return;editor.replaceChildren();await refresh();if(active())status('서버 저장 완료');}catch(err){error(err)}finally{saving=false;save.disabled=false;}};
  editor.scrollIntoView({block:'start',behavior:'instant'});return controls;
 }
 function tripEditor(t){
  const x=t??{groupId:groups[0]?.id,name:'',region:'',scope:'domestic',start:'',end:'',people:1,status:'계획중'};
  formFor(t?'여행 수정':'여행 등록',f=>{const g=field(f,'소속 그룹','groupId',x.groupId,groups.map(g=>({value:g.id,label:g.name})));if(t)g.disabled=true;
   field(f,'여행 제목','name',x.name);field(f,'지역','region',x.region,null,'text',false);field(f,'국내·해외','scope',x.scope,[{value:'domestic',label:'국내'},{value:'overseas',label:'해외'}]);const more=add(f,'details');add(more,'summary','국가·세부 지역 (선택)');field(more,'국가','country',x.country,null,'text',false);field(more,'세부 지역','area',x.area,null,'text',false);field(f,'출발일','start',x.start,null,'date');field(f,'종료일','end',x.end,null,'date');field(f,'인원','people',x.people,null,'number');field(f,'상태','status',x.status,['계획중','여행중','완료 대기중']);},
   async v=>{if(t)await store.updateTrip(t.id,{...v,groupId:t.groupId});else{selected=await store.createTrip(v);filter.value='all';year.value='all';state.value='all';group.value='all';}});
 }
 function scheduleEditor(s){
  const t=loaded.trip.id,x=s??{day:1,time:'09:00',place:'',category:'식당',budgetCategory:'식당',budget:0};
  formFor(s?'일정 수정':'일정 추가',f=>{field(f,'일차','day',x.day,null,'number');field(f,'시간','time',x.time,null,'time');field(f,'장소','place',x.place);field(f,'일정 분류','category',x.category,null,'text',false);field(f,'가계부 분류','budgetCategory',x.budgetCategory,CATEGORIES);field(f,'예산(원)','budget',x.budget,null,'number');const more=add(f,'details');add(more,'summary','주소·연락처·메모·좌표 (선택)');for(const [label,k] of [['주소','address'],['전화','phone'],['장소 메모','memo'],['지출 메모','expenseMemo']])field(more,label,k,x[k],null,'text',false);field(more,'위도','lat',x.lat,null,'text',false);field(more,'경도','lng',x.lng,null,'text',false);if(mapProvider(loaded.trip.scope)==='kakao')mountKakaoPicker(f,{active});},
   v=>store.saveSchedule(t,{...v,done:x.done===true},s?.id??null));
 }
 function expenseEditor(e,preferred=null){
  const t=loaded.trip.id,schedules=loaded.schedules.filter(s=>master||s.budget>=1);
  const x=e??(preferred?expenseSeed(preferred):{stage:'여행중',scheduleId:'',cat:'식당',place:'',amount:0,memo:''});
  formFor(e?'지출 수정':'지출 입력',f=>{
   field(f,'지출 시기','stage',x.stage,['여행전','여행중','여행후']);
   const linked=field(f,'연결 일정','scheduleId',x.scheduleId,[{value:'',label:master?'연결 없음':'일정 선택'},...schedules.map(s=>({value:s.id,label:s.day+'일차 '+s.time+' '+s.place}))], 'text',!master);
   const cat=field(f,'분류','cat',x.cat,CATEGORIES),place=field(f,'장소','place',x.place);
   function apply(){const s=schedules.find(s=>s.id===linked.value);if(s){if(!Array.from(cat.options).some(o=>o.value===s.budgetCategory)){const o=node('option',s.budgetCategory);o.value=s.budgetCategory;cat.append(o);}cat.value=s.budgetCategory;place.value=s.place;}else if(!master){cat.value='';place.value='';}}
   linked.onchange=apply;if(e&&!master)linked.disabled=true;if(!master)cat.disabled=true;
   if(!e&&preferred){linked.value=preferred.id;apply();}else if(!e&&!master&&schedules.length){linked.value=schedules[0].id;apply();}
   field(f,'금액(원)','amount',x.amount,null,'number');field(f,'지출 메모','memo',x.memo,null,'text',false);return {linked,cat};
  },(v,c)=>store.saveExpense(t,{...v,scheduleId:c.linked.value,cat:c.cat.value},e?.id??null));
 }
 function render(){
  detail.replaceChildren();if(!loaded)return;const {trip,schedules,expenses}=loaded;
  const hero=add(detail,'div');hero.className='trip-hero';add(hero,'h3',trip.name);add(hero,'p',`${trip.region||trip.area||trip.country||''} · ${tripDay(trip.start,1)} ~ ${tripDay(trip.end,1)}`);add(hero,'small',statusLabel(trip.status)+' · '+trip.people+'명');
  if(master){const tools=add(hero,'details');add(tools,'summary','공유 · 자료관리');action(tools,'이 여행 공유',()=>{if(leaveAllowed())onPanel('sharePanel');});action(tools,'이 여행 자료관리',()=>{if(leaveAllowed())onPanel('backupPanel');});}if(trip.status==='여행완료'){add(detail,'p','완료된 여행 · 통계 및 공유 조회만 가능합니다.');renderLedger(detail,schedules,expenses,CATEGORIES,trip);if(master)action(detail,'여행 재개방',async()=>{if(!confirm('완료 상태를 해제하고 수정 가능한 상태로 되돌릴까요?'))return;await store.setCompleted(trip.id,false);await refresh();});return;}
  if(master){const manage=add(detail,'details');manage.className='manage-actions';add(manage,'summary','여행 관리 · 수정 / 완료 / 보관');action(manage,'여행 완료 확정',async()=>{if(hasEditor())throw Error('입력 중인 내용을 먼저 저장하거나 취소하세요.');if(changed)throw Error('변경 내용을 먼저 갱신하세요.');if(!confirm('여행을 완료하면 일정·가계부 등 수정과 삭제가 잠깁니다. 완료할까요?'))return;await store.setCompleted(trip.id,true);await refresh();});action(manage,'여행 수정',()=>tripEditor(trip));action(manage,'여행 삭제(보관)',async()=>{if(!confirm('여행을 보관함으로 이동할까요? 기존 공유 링크가 차단됩니다.'))return;if(!confirm('다시 확인합니다. 기록은 보존되지만 기존 공유 링크는 복구되지 않습니다.'))return;await store.archiveTrip(trip.id,true);await refresh();});}
  const sum=totals(schedules,expenses),summary=add(detail,'div');summary.className='money-summary';for(const [label,value] of [['예산',sum.budget],['지출',sum.actual],['잔액',sum.budget-sum.actual]]){const c=add(summary,'div');add(c,'small',label);add(c,'strong',fmt(value));}add(detail,'small','순수 여행비용 '+fmt(sum.pureActual));
  const tabs=add(detail,'nav');tabs.className='trip-tabs focus-tabs';tabs.setAttribute('aria-label','여행 상세 메뉴');const list=add(tabs,'button','목록');list.type='button';list.onclick=goHome;const panels={};const tabButtons={};for(const [key,label] of [['schedule','일정·지도'],['ledger','가계부'],['extras','공지·준비물·차량']]){const b=add(tabs,'button',label);b.type='button';tabButtons[key]=b;}
  for(const key of Object.keys(tabButtons)){const p=add(detail,'div');p.className='trip-view';p.dataset.view=key;panels[key]=p;}
  function showTab(key){if(!panels[key])return;viewTab=key;for(const k of Object.keys(panels)){panels[k].hidden=k!==key;tabButtons[k].setAttribute('aria-current',String(k===key));}}
  for(const key of Object.keys(tabButtons))tabButtons[key].onclick=()=>{if(key===viewTab)return;if(!leaveAllowed())return;editor.replaceChildren();showTab(key);detail.scrollIntoView({block:'start'});};
  const schedulePanel=panels.schedule,ledgerPanel=panels.ledger,extrasPanel=panels.extras;
  renderRoute(schedulePanel,schedules,{start:trip.start,scope:trip.scope});
  add(schedulePanel,'h3','여행 일정');if(master)action(schedulePanel,'일정 추가',()=>scheduleEditor());
  let lastDay=null,lastBand=null;for(const s of [...schedules].sort((a,b)=>a.day-b.day||a.time.localeCompare(b.time))){
   if(lastDay!==s.day){add(schedulePanel,'h4',s.day+'일차 · '+tripDay(trip.start,s.day));lastDay=s.day;lastBand=null;}const band=timeBand(s.time);if(lastBand!==band){add(schedulePanel,'small',band);lastBand=band;}
   const a=add(schedulePanel,'article');a.className='schedule-card';add(a,'strong',s.day+'일차 '+s.time+' · '+s.place);add(a,'p',s.category+' / 예산 '+fmt(s.budget));if(s.address)add(a,'small',s.address);if(s.phone){const p=add(a,'p');const l=add(p,'a',s.phone);l.href='tel:'+s.phone.replace(/[^0-9+]/g,'');}if(s.memo)add(a,'p',s.memo);if(s.expenseMemo)add(a,'p','지출 메모: '+s.expenseMemo);if(master){action(a,'일정 수정',()=>scheduleEditor(s));action(a,'일정 삭제(보관)',async()=>{if(!confirm('일정을 보관할까요? 연결 지출·메뉴·사진 원본은 보존됩니다. 공개 자료는 별도로 갱신해야 합니다.'))return;await store.archiveRecord(trip.id,s.id,'schedules',true);await select(trip.id);});}
   if(master||s.budget>=1)action(a,'이 일정 지출 입력',()=>expenseEditor(null,s));
   mountMedia({root:a,api,tripId:trip.id,key:s.id,writable:master,error,active:()=>active()&&selected===trip.id});
   if(['식당','카페/간식'].includes(s.budgetCategory))mountMenu({root:a,api,member,tripId:trip.id,schedule:s,error,active:()=>active()&&selected===trip.id});
  }
  add(ledgerPanel,'h3','가계부');if(master||schedules.some(s=>s.budget>=1))action(ledgerPanel,'지출 입력',()=>expenseEditor());renderLedger(ledgerPanel,schedules,expenses,CATEGORIES,trip);
  let lastStage=null;const stageOrder=['여행전','여행중','여행후'];for(const e of [...expenses].sort((a,b)=>{const rank=x=>stageOrder.includes(x.stage)?stageOrder.indexOf(x.stage):3;return rank(a)-rank(b)||String(a.stage).localeCompare(String(b.stage));})){if(lastStage!==e.stage){add(ledgerPanel,'h4',e.stage||'시기 미정');lastStage=e.stage;}const a=add(ledgerPanel,'article');add(a,'strong',e.place+' · '+fmt(e.amount));add(a,'small',e.stage+' · '+e.cat);if(e.memo)add(a,'p',e.memo);if(master||(e.authorMemberId===member.memberId&&schedules.some(s=>s.id===e.scheduleId&&s.budget>=1)))action(a,'지출 수정',()=>expenseEditor(e));
   if(master)action(a,'지출 삭제(보관)',async()=>{if(!confirm('이 지출을 보관할까요? 활성 비용 합계에서 제외되며 영수증 원본은 보존됩니다. 공개 자료는 별도로 갱신해야 합니다.'))return;await store.archiveRecord(trip.id,e.id,'expenses',true);await select(trip.id);});
   if(master||e.authorMemberId===member.memberId)mountMedia({root:a,api,tripId:trip.id,key:e.id,receipt:true,writable:master||schedules.some(s=>s.id===e.scheduleId&&s.budget>=1&&s.budgetCategory===e.cat),error,active:()=>active()&&selected===trip.id});}
  renderExtras({root:extrasPanel,tripId:trip.id,data:loaded.extras,api,member,roster:roster.filter(m=>m.groupId===trip.groupId),reload:()=>select(trip.id),error,active:()=>active()&&selected===trip.id});
  if(master){const saved=add(detail,'details');add(saved,'summary','보관된 일정·지출 복구');for(const [kind,rows] of [['schedules',loaded.archivedSchedules],['expenses',loaded.archivedExpenses]])for(const x of rows){const a=add(saved,'article');add(a,'strong',x.place);action(a,'복구',async()=>{await store.archiveRecord(trip.id,x.id,kind,false);await select(trip.id);});}}
  add(detail,'small','보관은 원본 삭제가 아닙니다. 사진·메뉴·날씨는 선택 시 조회하며, 공개 링크는 직접 갱신합니다.');showTab(viewTab);
 }
 async function select(t){if(t!==selected)viewTab='schedule';setFocus(!!t);endWatch();syncText.textContent='서버 자료 확인 중';selected=t;const stamp=++seq;loaded=null;detail.replaceChildren();editor.replaceChildren();if(!t||!active())return;add(detail,'p','서버에서 여행 자료 조회 중');try{const [v,extras]=await Promise.all([store.getTrip(t),api.extras.load(t)]);if(active()&&seq===stamp){if(v.trip.archived===true){detail.replaceChildren();add(detail,'p','보관된 여행입니다.');return;}loaded={...v,schedules:v.schedules.filter(x=>x.archived!==true),expenses:v.expenses.filter(x=>x.archived!==true),archivedSchedules:v.schedules.filter(x=>x.archived===true),archivedExpenses:v.expenses.filter(x=>x.archived===true),extras};render();syncText.textContent='서버 자료 조회 완료 · 변경 감지 중';stopWatch=store.watchCore(t,v,()=>{if(active()&&seq===stamp)markChanged();},e=>{if(!active()||seq!==stamp)return;if(e.code==='permission-denied'){endWatch();loaded=null;detail.replaceChildren();editor.replaceChildren();syncText.textContent='접근 권한을 다시 확인하세요.';}else{markChanged();syncText.textContent='서버 연결 확인 필요 · 새로고침하세요.';}});}}catch(e){if(active()&&seq===stamp){detail.replaceChildren();error(e);}throw e;}}
 async function refresh(){if(!active())return;const [rows,gs,rs]=await Promise.all([store.listTrips(),master?api.groups():Promise.resolve([]),master?api.list():Promise.resolve([])]);if(!active())return;tripList=rows.filter(x=>x.archived!==true);groups=gs;roster=rs;archiveBar.replaceChildren();if(master){const d=add(archiveBar,'details');add(d,'summary','보관된 여행 복구');for(const t of rows.filter(x=>x.archived===true)){const a=add(d,'article');add(a,'strong',t.name);action(a,'복구',async()=>{await store.archiveTrip(t.id,false);await refresh();});}}function fill(select,items){const old=select.value;select.replaceChildren();for(const [val,label] of items){const o=add(select,'option',label);o.value=val;}if(items.some(x=>x[0]===old))select.value=old;}
 fill(year,[['all','모든 연도'],...[...new Set(tripList.map(t=>String(t.start).slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort().reverse().map(y=>[y,y+'년'])]);fill(group,[['all','모든 그룹'],...groups.map(g=>[g.id,g.name])]);await applyFilters();}
 function visibleTrips(){return filterTrips(tripList,{scope:filter.value,year:year.value,status:state.value,group:group.value});}
 function renderCards(){const visible=visibleTrips();picker.replaceChildren();const empty=add(picker,'option','여행 선택');empty.value='';cards.replaceChildren();heading.textContent='내 여행 일정 목록 · '+visible.length+'건';if(!visible.length){add(cards,'p','해당 조건의 여행이 없습니다.');return;}
  const folders=new Map();for(const t of visible){const key=grouping.value==='region'?((['domestic','kr'].includes(t.scope)?'국내':'해외')+' · '+(t.region||t.area||t.country||'기타')):String(t.start||'').slice(0,4)+'년';if(!folders.has(key))folders.set(key,[]);folders.get(key).push(t);}
  for(const [name,rows] of folders){const folder=add(cards,'details');folder.className='trip-folder';folder.open=folders.size===1||rows.some(t=>t.id===selected);add(folder,'summary',name+' · '+rows.length+'건');for(const t of rows){const o=add(picker,'option',t.name);o.value=t.id;const b=add(folder,'button');b.type='button';b.className='trip-card';b.dataset.tripId=t.id;b.setAttribute('aria-pressed',String(t.id===selected));add(b,'strong',t.name);add(b,'small',(t.region||t.area||t.country||'')+' · '+tripDay(t.start,1));add(b,'span',statusLabel(t.status)+' · '+t.people+'명');b.onclick=()=>{if(!leaveAllowed())return;viewTab='schedule';select(t.id).then(()=>root.scrollIntoView({block:'start'})).catch(()=>{});};}}
  picker.value=selected;}
 async function applyFilters(){renderCards();if(selected&&visibleTrips().some(t=>t.id===selected)){await select(selected);}else{await select('');setFocus(false);syncText.textContent='여행 목록 조회 완료';}}
 for(const f of [filter,year,state,group,grouping]){let prior=f.value;f.onfocus=()=>{prior=f.value;};f.onchange=()=>{if(!leaveAllowed()){f.value=prior;return;}prior=f.value;editor.replaceChildren();renderCards();};}
 action(listBar,'새로고침',confirmRefresh);if(master)action(listBar,'새 여행 등록',()=>{if(!groups.length)throw Error('회원관리에서 그룹을 먼저 생성하세요.');tripEditor();});
 return {refresh,selectedTrip:()=>selected,canLeave:leaveAllowed,clear(){endWatch();alive=false;seq++;loaded=null;tripList=[];groups=[];roster=[];root.replaceChildren();},async exportCore(){if(!active()||!selected||!master)throw Error('여행을 선택하세요.');const t=selected,[v,extras]=await Promise.all([store.getTrip(t),api.extras.load(t)]);if(!active()||t!==selected)throw Error('여행 선택 변경됨');return {format:'tripoh-core-export',schema:1,complete:false,exportedAt:new Date().toISOString(),excludes:['personalChecks','photos','receipts','menus','orders','members','shareRegistry','sharedTrips'],state:{trips:[v.trip],schedules:v.schedules.map(s=>({...s,tripId:t})),expenses:v.expenses.map(e=>({...e,tripId:t})),notices:extras.notices.map(n=>({...n,tripId:t})),checkCategories:extras.checks.map(c=>({...c,tripId:t})),cars:extras.cars.map(c=>({...c,tripId:t}))}};},async shareSource(){if(!active()||!selected||!master)throw Error('공유할 여행을 선택하세요.');const t=selected,[v,extra]=await Promise.all([store.getTrip(t),api.extras.load(t)]);if(!active()||t!==selected)throw Error('여행 선택 변경됨');if(v.trip.archived===true)throw Error('보관된 여행은 공유할 수 없습니다.');return {trips:[v.trip],schedules:v.schedules.filter(x=>x.archived!==true).map(s=>({...s,tripId:t})),expenses:v.expenses.filter(x=>x.archived!==true).map(e=>({...e,tripId:t})),notices:extra.notices.map(n=>({...n,tripId:t}))};}};
}
