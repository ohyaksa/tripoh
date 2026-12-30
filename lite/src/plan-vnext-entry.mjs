import {downloadFreshAdminRequest} from './fresh-admin-request.mjs';
import {mountDestinationInfo} from './overseas-tools.mjs';
import {countryName} from './route-plan.mjs';
import {mountRouteEditor} from './route-editor.mjs';
import {homeTripSections,filterTrips,displayStatus} from './travel-home.mjs';
import {mountCover,catalog} from './route-cover.mjs';
// Only explicitly constructed local demo store may enter this workspace.
// Never fall back to legacy writes or silently activate an operating trip.
import {mountIsolatedTripWorkspace} from './plan-vnext-workspace.mjs';
export function mountIsolatedTravelEntry(root,store,{status=()=>{},isCurrent=()=>true,member=null,groups=async()=>[]}={}){
 if(!store?.planVNext||typeof store.listTrips!=='function')throw Error('격리 여행 저장소 확인');
 let alive=true,sequence=0,selected='',last='',work=null,pending=false,editing=false;
 const href=new URL('./plan-vnext-workspace.css',import.meta.url).href;let css=null;if(![...document.querySelectorAll('link[rel=stylesheet]')].some(e=>e.href===href)){css=document.createElement('link');css.rel='stylesheet';css.href=href;document.head.append(css);}
 const active=()=>alive&&isCurrent();
 const clearView=()=>{work?.dispose();root.replaceChildren();work=null;selected='';editing=false;};
 const canLeave=()=>!pending&&!editing&&(!work||work.canLeave());
 const beforeUnload=e=>{if(active()&&!canLeave()){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',beforeUnload);
 const fail=()=>{throw Error('격리 신규 DB에서 기존 공유·원본 내보내기 경로 사용 금지');};
 const button=(p,label,action)=>{let b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>void action();p.append(b);return b;};
 const add=(p,tag,label)=>{const e=document.createElement(tag);if(label!==undefined)e.textContent=label;p.append(e);return e;};
 async function editor(t=null){
  if(!active()||!canLeave()||member?.role!=='master')return;
  const stamp=++sequence;pending=true;clearView();
  try{
   const h=t?await store.getTripAccess(t):null,v=t?await store.planVNext.readWorkspace(t):null,gs=await groups();if(!active()||stamp!==sequence)return;
   if(h?.status==='여행완료')throw Error('완료 여행은 재개방 후 수정');
   editing=true;const form=add(root,'form');form.className='trip-edit';
   add(form,'h2',t?'여행정보·여행구간 수정':'여행 등록');
   const fields={};for(const [k,label,type] of [['name','여행 이름','text'],['groupId','그룹','select'],['scope','여행 구분','select'],['region','지역','text'],['area','세부 지역','text'],['country','국가','text'],['start','시작일','date'],['end','종료일','date'],['people','인원','number']]){
    const l=add(form,'label',label),e=add(l,type==='select'?'select':'input');e.setAttribute('aria-label',label);if(type!=='select')e.type=type;
    if(k==='scope')for(const [id,name] of [['domestic','국내'],['overseas','해외'],['kr','국내(기존)']]){const o=add(e,'option',name);o.value=id;}
    if(k==='groupId')for(const g of gs){const o=add(e,'option',g.name);o.value=g.id;}
    if(h)e.value=h[k];else if(k==='people')e.value='1';if(t&&['groupId','scope','start','people'].includes(k))e.disabled=true;if(t&&k==='end')e.min=h.end;fields[k]=e;
   }
   const route=mountRouteEditor(form,{trip:h,scope:fields.scope,load:()=>store.getRoute(h)});
   if(v?.revision>0){form.querySelector('.route-editor').inert=true;add(form,'p','연결 자료가 있는 구간은 변경 보호 중입니다.');}
   const msg=add(form,'p');msg.setAttribute('role','status');const cancel=button(form,'취소',async()=>{if(pending)return;editing=false;await (t?open(t):refresh());});
   const save=button(form,'저장',async()=>{if(!active()||pending)return;pending=true;save.disabled=cancel.disabled=true;try{const input={...Object.fromEntries(Object.entries(fields).map(([k,e])=>[k,e.value])),status:h?.status??'계획중'};input.plan=route.value(input);const id=t??await store.createTrip(input);if(t)await store.updateTrip(t,input,{freshEpoch:h.freshEpoch,scheduleRevision:h.scheduleRevision,revision:v.revision});if(!active())return;editing=false;pending=false;await open(id);}catch(e){msg.textContent=e.message;}finally{pending=false;save.disabled=cancel.disabled=false;}});
   form.onsubmit=e=>e.preventDefault();
  }catch(e){status(e.message);editing=false;}finally{pending=false;}
 }
 async function presentation(t,focusCover=false){
  if(!active()||!canLeave()||member?.role!=='master'||!store.updatePresentation)return;
  const stamp=++sequence;pending=true;clearView();
  try{
   const h=await store.getTripAccess(t),v=await store.planVNext.readWorkspace(t);if(!active()||stamp!==sequence)return;
   if(!v.editable)throw Error('완료 또는 잠금 여행');
   editing=true;const form=add(root,'form');add(form,'h2','대표 사진 및 공지');const l=add(form,'label','공용 대표 사진'),select=add(l,'select');select.setAttribute('aria-label','공용 대표 사진');
   const auto=add(select,'option','자동 선택');auto.value='';for(const a of catalog){const o=add(select,'option',a.alt);o.value=a.id.slice(-3);}select.value=h.coverAsset??'';
   const preview=add(form,'div');preview.className='fresh-cover-preview';const draw=()=>mountCover(preview,{destinations:[],visits:[]},{trip:{...h,coverAsset:select.value}});select.onchange=draw;draw();if(focusCover)select.focus();
   const fields=[0,1].map(i=>{const l=add(form,'label','공지 '+(i+1)),e=add(l,'textarea');e.setAttribute('aria-label','공지 '+(i+1));e.maxLength=300;e.value=h.notices?.[i]??'';return e;});
   const msg=add(form,'p');msg.setAttribute('role','status');form.onsubmit=e=>e.preventDefault();
   const cancel=button(form,'취소',async()=>{if(pending)return;editing=false;await open(t);});
   const save=button(form,'저장',async()=>{if(pending||!active())return;pending=true;save.disabled=cancel.disabled=true;try{await store.updatePresentation(t,{coverAsset:select.value,notices:fields.map(x=>x.value.trim()).filter(Boolean)},{freshEpoch:h.freshEpoch,scheduleRevision:h.scheduleRevision,revision:v.revision});editing=false;pending=false;await open(t);}catch(e){msg.textContent=e.message;}finally{pending=false;save.disabled=cancel.disabled=false;}});
  }catch(e){editing=false;status(e.message);}finally{pending=false;}
 }
 async function deleteTrip(row){
  const api=store.planVNext;if(!active()||!canLeave()||member?.role!=='master'||!(api.deleteFreshTrip||api.prepareFreshDeletionRequest))return;
  if(!confirm('이 여행의 모든 자료만 영구삭제할까요? 다른 여행과 공용 사진은 유지됩니다.'))return;
  const name=prompt('영구삭제를 확인하려면 여행 이름을 입력하세요.');if(name!==row.name)return status('삭제 확인 불일치');
  const args={tripId:row.tripId,epoch:row.epoch,tripName:name,confirmation:'DELETE_TRIP',secondConfirmation:'PERMANENT_DELETE'};
  pending=true;try{
   if(api.prepareFreshDeletionRequest){const request=await api.prepareFreshDeletionRequest(args);if(!active())return;downloadFreshAdminRequest(request);status('관리자 삭제 요청 파일 준비 완료 · 아직 삭제하지 않았습니다. 관리자 도구 실행 후 여행 목록을 다시 조회하세요.');}
   else{const out=await api.deleteFreshTrip(args);pending=false;await refresh();status(out.done?'해당 여행 영구삭제 완료':'삭제 진행 중 · 목록에서 재개');}
  }catch(e){status('삭제 요청 실패: '+e.message);if(!api.prepareFreshDeletionRequest){pending=false;await refresh();}}finally{pending=false;}
 }
 async function refresh(){
  if(!active()||!canLeave())return;
  const stamp=++sequence;pending=true;const previous=selected;clearView();const readyButtons=[];const readyButton=(parent,label,action)=>{const b=button(parent,label,action);b.disabled=pending;readyButtons.push(b);return b;};
  try{
   const rows=await store.listTrips();if(!active()||stamp!==sequence)return;
   const heading=document.createElement('h2');heading.textContent=store.fresh?'TripOh 여행 목록':'격리 여행 목록';root.append(heading);
   const list=document.createElement('section');root.append(list);if(store.fresh)list.className='trip-home fresh-trip-home';
   if(store.fresh){
    if(member?.role==='master')readyButton(list,'여행 등록',()=>editor());
    const sections=homeTripSections(rows);let full=false,mode='all';const filters=add(list,'div');const cards=add(list,'div');
    const render=()=>{cards.replaceChildren();const groups=full?[['전체 여행',filterTrips(rows).filter(t=>mode==='all'||(mode==='domestic'?['domestic','kr'].includes(t.scope):t.scope==='overseas'))]]:[['다가오는 여행',[sections.upcoming]],['완료 여행',[sections.completed]],['최근 여행',sections.recent],['국내 여행',sections.domestic],['해외 여행',sections.overseas]];
     for(const [label,ts] of groups){const part=add(cards,'section');part.className='trip-folder';add(part,'h3',label);for(const t of ts.filter(Boolean)){const card=add(part,'article');card.className='trip-card';card.dataset.scope=t.scope;const cover=add(card,'div');cover.className='trip-card-cover';mountCover(cover,{destinations:[],visits:[]},{trip:t});const details=add(card,'div');details.className='trip-card-content';const b=readyButton(details,t.name??t.id,()=>open(t.id));b.dataset.tripId=t.id;add(details,'small',[t.region,t.area].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join(' · ')+' · '+displayStatus(t));add(details,'small',t.start+' ~ '+t.end);
      let held=false,timer=null,origin=null;const stop=()=>{clearTimeout(timer);timer=null;};card.onclick=e=>{if(held){held=false;return;}if(!e.target.closest('button')&&!b.disabled)void open(t.id);};
      if(member?.role==='master'&&t.status!=='여행완료'&&store.updatePresentation){for(const im of cover.querySelectorAll('img'))im.draggable=false;const hold=()=>{stop();held=true;void presentation(t.id,true);};let started=0;cover.addEventListener('pointerdown',e=>{if(pending||e.button!==0)return;held=false;origin=[e.clientX,e.clientY];started=performance.now();try{cover.setPointerCapture(e.pointerId);}catch{}timer=setTimeout(hold,650);});cover.addEventListener('pointermove',e=>{if(origin&&Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>8){started=0;stop();}});cover.addEventListener('pointerup',()=>{if(started&&performance.now()-started>=650&&!held)hold();started=0;stop();});cover.addEventListener('pointercancel',()=>{started=0;stop();});cover.oncontextmenu=e=>e.preventDefault();}}}
    };for(const [m,label] of [['all','시간순'],['domestic','국내'],['overseas','해외']])button(filters,label,()=>{mode=m;full=true;render();});button(list,'전체보기 / 요약보기',()=>{full=!full;render();});render();
    if(member?.role==='master'&&store.planVNext.listFreshDeletionJobs){try{const jobs=await store.planVNext.listFreshDeletionJobs();if(!active()||stamp!==sequence)return;for(const j of jobs){const row=add(list,'article');add(row,'p',j.name+' · 삭제 잠금 · '+j.deleted+'건 처리');readyButton(row,store.planVNext.prepareFreshDeletionRequest?'잠금 삭제 재개 요청':'잠금 삭제 재개',()=>deleteTrip(j));}}catch(e){add(list,'p','삭제 작업 조회 실패: '+e.message);}}
   }else for(const t of rows.filter(t=>!t.archived)){const b=readyButton(list,t.name??t.id,()=>open(t.id));b.dataset.tripId=t.id;}
   if(previous&&rows.some(t=>t.id===previous&&!t.archived))status('여행 목록 다시 조회 완료');
  }catch(e){if(active()&&stamp===sequence){clearView();status(e.message);}}
  finally{if(stamp===sequence){pending=false;for(const b of readyButtons)b.disabled=false;}}
 }
 async function open(t){
  if(!active()||!canLeave())return;const stamp=++sequence;pending=true;clearView();
  const back=button(root,'여행 목록',refresh);back.disabled=true;const controls=[];const guarded=(label,action)=>{const b=button(root,label,action);b.disabled=true;controls.push(b);return b;};
  try{if(store.fresh&&member?.role==='master'){
   const h=await store.getTripAccess(t),v=await store.planVNext.readWorkspace(t);if(!active()||stamp!==sequence)return;
   if(h.status!=='여행완료'){guarded('여행정보·여행구간 수정',()=>editor(t));if(store.updatePresentation&&!v.restoredLocked)guarded('대표 사진 및 공지',()=>presentation(t));}
   if(store.planVNext.deleteFreshTrip||store.planVNext.prepareFreshDeletionRequest)guarded(store.planVNext.prepareFreshDeletionRequest?'여행 영구삭제 요청':'여행 영구삭제',()=>deleteTrip({tripId:t,epoch:h.freshEpoch,name:h.name}));
   if(!v.restoredLocked)guarded(h.status==='여행완료'?'여행 재개방':'여행 완료',async()=>{if(!active()||!canLeave()||!confirm('여행 상태를 변경할까요?'))return;pending=true;try{await store.setCompleted(t,h.status!=='여행완료',{freshEpoch:h.freshEpoch,scheduleRevision:h.scheduleRevision,revision:v.revision});pending=false;await open(t);}catch(e){status(e.message);}finally{pending=false;}});
  }
  }catch(e){pending=false;back.disabled=false;status(e.message);return;}
  const target=document.createElement('div');root.append(target);
  if(store.fresh)try{const h=await store.getTripAccess(t);if(!active()||stamp!==sequence)return;if(h.status!=='여행완료'&&['overseas','global'].includes(h.scope)){const info=document.createElement('section');root.insertBefore(info,target);const country=/^[A-Z]{2}$/.test(h.country)?countryName(h.country):h.country;mountDestinationInfo(info,{...h,country},{fxMode:'manual',active:()=>active()&&stamp===sequence});}if(h.status!=='여행완료'&&h.notices?.length){const panel=document.createElement('section');panel.className='fresh-notices';add(panel,'h3','공지');for(const n of h.notices)add(panel,'p',n);root.insertBefore(panel,target);}}catch(e){if(active())status('공지 조회 실패: '+e.message);}
  try{const next=await mountIsolatedTripWorkspace(target,{api:store.planVNext,tripId:t,listTargets:()=>store.listTrips(),isCurrent:()=>active()&&stamp===sequence});if(!active()||stamp!==sequence){next.dispose();target.remove();return;}work=next;selected=t;last=t;back.disabled=false;for(const b of controls)b.disabled=false;status('격리 여행 조회 완료');}
  catch(e){if(active()&&stamp===sequence){target.replaceChildren();back.disabled=false;status('격리 여행 접근 실패: '+e.message);}}
  finally{if(stamp===sequence)pending=false;}
 }
 return Object.freeze({refresh,selectedTrip:()=>selected,lastTrip:()=>last,canLeave,pauseConvenience(){work?.pauseConvenience?.();},applyPreferences(){},clear(){alive=false;sequence++;pending=false;window.removeEventListener('beforeunload',beforeUnload);css?.remove();clearView();},exportCore:fail,shareSource:fail});
}
