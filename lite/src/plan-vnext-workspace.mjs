import {downloadFreshAdminRequest} from './fresh-admin-request.mjs';
import {renderRoute} from './route-weather.mjs';
import {saveFreshOfflineView,syncFreshOfflineRecords} from './fresh-offline-local.mjs';
import {compressImage} from './media-store.mjs';
import {sealFreshExpenseDraft,sealFreshPersonalDraft} from './fresh-draft.mjs';
// Opt-in isolated workflow only. Does not import production Firebase or legacy write handlers.
import {mountIsolatedDomainEditor} from './plan-vnext-editor.mjs';
import {previewMovementShift} from './plan-vnext-movement.mjs';
import {dayDate} from './route-plan.mjs';
import {sealExpenseDraft} from './plan-vnext-recovery.mjs';
import {openIsolatedDraftStorage} from './plan-vnext-draft-idb.mjs';
const add=(p,t,v)=>{const e=document.createElement(t);if(v!==undefined)e.textContent=v;p.append(e);return e;};
const btn=(p,t,fn)=>{const b=add(p,'button',t);b.type='button';b.onclick=fn;return b;};
const field=(p,label,type='text',v='')=>{const l=add(p,'label',label+' '),e=add(l,type==='select'?'select':type==='textarea'?'textarea':'input');if(!['select','textarea'].includes(type))e.type=type;e.setAttribute('aria-label',label);if(type!=='select')e.value=v??'';return e;};
const opt=(p,value,label=value)=>{const e=add(p,'option',label);e.value=value;};
const amount=n=>Number.isSafeInteger(n)?n.toLocaleString('ko-KR')+'원':'확인 불가';
const numeric=(e,{integer=true,empty=null}={})=>{if(e.value==='')return empty;const n=Number(e.value);if(!Number.isFinite(n)||n<0||integer&&!Number.isSafeInteger(n))throw Error('숫자 입력 확인');return n;};
const own=x=>{const {id,locator,rev,op,...r}=x;return r;};
const tabs={schedule:'세부 일정',services:'여행구간·숙박·교통·예약·경유지',expense:'경비',settlement:'공동정산',orders:'주문',checks:'준비물',records:'기록',data:'자료 관리'};
export async function mountIsolatedTripWorkspace(root,{api,tripId,listTargets=null,makeOp=()=>crypto.randomUUID().replaceAll('-','').slice(0,24),confirmDiscard=()=>confirm('저장하지 않은 입력을 취소할까요?'),isCurrent=()=>true}){
 root.classList.add('plan-vnext-workspace');let snap,tab='schedule',busy=false,dirty=false,child=null,retry=null,epoch=0,entry='route',disposed=false,owner=null,offlineCancel=null,dayFilter='all';
 const active=()=>!disposed&&isCurrent();
 const ensure=()=>{if(!active())throw Error('계정 또는 화면 변경');};
 const hand=()=>snap.editable&&snap.role==='master';
 const member=()=>snap.editable&&snap.role==='member';
 const load=async()=>{ensure();const s=await api.readWorkspace(tripId);ensure();if(!s||!['master','member'].includes(s.role)||typeof s.actorUid!=='string'||!s.actorUid)throw Error('여행 접근 확인');const identity=JSON.stringify([s.actorUid,s.role,s.memberId]);if(owner&&owner!==identity){dispose();throw Error('계정 변경');}owner=identity;snap=s;root.classList.toggle('fresh-plan-workspace',!!s.freshEpoch);};
 const mark=()=>{dirty=true;};
 let status,content,nav,title;const dirtyForms=new Set();
 const setStatus=s=>{if(active()&&status)status.textContent=s;};
 const lock=(v)=>{busy=v;if(content){content.inert=v;content.setAttribute('aria-busy',String(v));for(const b of content.querySelectorAll('button')){if(v&&!b.disabled){b.disabled=true;b.dataset.vnextBusy='1';}else if(!v&&b.dataset.vnextBusy==='1'){b.disabled=false;delete b.dataset.vnextBusy;}}}if(nav){nav.inert=v;for(const b of nav.querySelectorAll('button'))b.disabled=v||b.dataset.tab===tab&&(!b.dataset.kind||b.dataset.kind===entry);}};
 const clear=()=>{dirty=false;dirtyForms.clear();retry=null;child=null;};
 function stableOp(label,payload){const sig=JSON.stringify([label,payload]);if(!retry||retry.sig!==sig)retry={sig,opId:makeOp()};return retry.opId;}
 async function commit(label,payload,run){
  if(busy||!active())return;lock(true);setStatus('저장 중…');let done=false;const opId=stableOp(label,payload);
  try{ensure();await run(opId);done=true;ensure();clear();await load();await draw();setStatus('저장 완료');}
  catch(e){setStatus((done?'저장 완료 · 다시 조회 필요: ':'저장 실패 · 입력 보존: ')+e.message);}
  finally{lock(false);}
 }
 const draftSlot=async draftId=>{if(!/^[-_a-zA-Z0-9]{1,29}$/.test(draftId)||!snap.memberId)throw Error('대기 자료 번호 확인');const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify((snap.freshEpoch?['fresh-workspace-draft',snap.freshEpoch,snap.actorUid,tripId,snap.memberId,draftId]:['workspace-draft',tripId,snap.memberId,draftId]))));return 'tripoh-vnext:'+Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');};
 const personalSlot=async id=>{if(!/^[-_a-zA-Z0-9]{1,80}$/.test(id)||!snap.freshEpoch)throw Error('대기 번호 확인');const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['fresh-personal-v2',snap.freshEpoch,snap.actorUid,tripId,id])));return 'tripoh-vnext:'+Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');};
 const saveExtras=(label,key,data)=>commit(label,{key,data},opId=>api.saveExtras(tripId,{expectedRevision:snap.revision,opId,items:{[key]:data}}));
 const pickSchedule=(p,label,eligible=()=>true)=>{const s=field(p,label,'select');for(const r of snap.schedules.filter(x=>x.locator?.kind==='single'&&eligible(x)))opt(s,r.id,r.day+'일차 '+r.place);return s;};
 function form(p,heading,build,save){const box=add(p,'section');add(box,'h3',heading);const values=build(box);const changed=()=>{mark();dirtyForms.add(box);};box.addEventListener('input',changed);box.addEventListener('change',changed);btn(box,'저장',()=>{try{if([...dirtyForms].some(x=>x!==box))throw Error('다른 입력을 저장하거나 취소한 후 진행하세요.');const v=values();save(v);}catch(e){setStatus(e.message);}});return box;}
 function scheduleForm(p,row=null){
  const r=row??{},isProtected=!!(r.timeFixed||r.done),box=add(p,'section');add(box,'h3',row?'일정 수정':'일정 추가');
  const day=field(box,'일차','number',r.day??(dayFilter==='all'?1:Number(dayFilter)));day.min='1';day.max='366';const place=field(box,'장소','text',r.place??''),time=field(box,'시각','time',r.time??''),cat=field(box,'분류','text',r.category??'관광'),budget=field(box,'예산','number',r.budget??0),km=field(box,'이동거리(km)','number',r.manualKm),mins=field(box,'이동시간(분)','number',r.manualMins),visit=field(box,'여행구간','select');
  km.step='any';mins.step='1';for(const v of snap.plan.visits.filter(x=>!x.archived))opt(visit,v.id,(v.order+1)+'구간');visit.value=r.visitId??snap.plan.visits.find(v=>!v.archived)?.id??'';
  const fixed=field(box,'시간고정','checkbox'),done=field(box,'완료','checkbox');fixed.checked=r.timeFixed===true;done.checked=r.done===true;fixed.disabled=r.timeFixed===true;done.disabled=r.done===true;
  for(const x of [day,time,km,mins,visit])x.disabled=isProtected;
  box.addEventListener('input',mark);box.addEventListener('change',mark);const scheduleId=row?.id??'n_'+makeOp();
  btn(box,'일정 저장',()=>{try{const d=numeric(day),v=snap.plan.visits.find(x=>x.id===visit.value),date=dayDate(snap.trip,d);if(!v||v.archived||date<v.start||date>v.end)throw Error('일차와 여행구간 날짜 확인');
   const input={...own(r),day:d,time:time.value,place:place.value.trim(),category:cat.value.trim(),budgetCategory:r.budgetCategory??'기타',budget:numeric(budget,{empty:0}),manualKm:numeric(km,{integer:false}),manualMins:numeric(mins),destinationId:v.destinationId,visitId:v.id,timeFixed:fixed.checked,done:done.checked};
   if(isProtected)for(const k of ['manualKm','manualMins'])if(!Object.hasOwn(r,k))delete input[k];if(!input.place)throw Error('장소 입력 확인');if(['durationMinutes','bufferMinutes'].some(k=>Object.hasOwn(input,k)))throw Error('체류·여유시간은 신규 일정에서 지원하지 않습니다.');
   commit('schedule',{scheduleId,input},opId=>api.saveSchedule(tripId,{scheduleId,input,expectedRevision:snap.revision,opId}));}catch(e){setStatus(e.message);}});
 }
 function renderSchedule(p){
  const rows=snap.schedules.slice().sort((a,b)=>(a.day??999)-(b.day??999)||(a.time||'99').localeCompare(b.time||'99')||a.id.localeCompare(b.id)),edit=add(p,'div'),list=add(p,'section');add(list,'h3','일정 목록');
  const renderRows=()=>{list.querySelectorAll('article,.fresh-day-heading,.fresh-day-empty').forEach(e=>e.remove());const selected=snap.freshEpoch&&dayFilter!=='all'?rows.filter(r=>r.day===Number(dayFilter)):rows;let lastDay=null;if(!selected.length){const msg=add(list,'p','등록된 일정이 없습니다.');msg.className='fresh-day-empty';}
  for(const r of selected){if(snap.freshEpoch&&Number.isInteger(r.day)&&r.day!==lastDay){const h=add(list,'h4',r.day+'일차 · '+dayDate(snap.tripInfo,r.day));h.className='fresh-day-heading';lastDay=r.day;}const line=add(list,'article');const timestamp=r.timestamp?.seconds;const history=Number.isFinite(timestamp)?new Date(timestamp*1000).toISOString().slice(0,16).replace('T',' ')+' UTC · 기존 연동 일정 ':'';add(line,'strong',history?history+r.id:(r.day??'')+'일차 '+(r.time??'')+' '+(r.place??r.id));const info=[r.category,r.timeFixed?'시간고정':null,r.done?'완료':null,r.manualKm!=null?r.manualKm+'km':null,r.manualMins!=null?'이동 '+r.manualMins+'분':null].filter(Boolean);if(info.length)add(line,'p',info.join(' · '));
   if(hand()&&r.locator?.kind==='single')btn(line,'일정 수정',()=>{if(dirty){setStatus('먼저 저장하거나 취소하세요.');return;}edit.replaceChildren();scheduleForm(edit,r);});
   if(hand()&&r.locator?.kind==='domain')btn(line,'연결 입력',()=>go('services','schedule'));
  }};
  if(snap.freshEpoch){const filter=field(list,'일정 날짜','select');opt(filter,'all','전체 일정');const days=Math.min(366,Math.round((Date.parse(snap.tripInfo.end)-Date.parse(snap.tripInfo.start))/86400000)+1);for(let d=1;d<=days;d++)opt(filter,String(d),d+'일차 · '+dayDate(snap.tripInfo,d));if(![...filter.options].some(x=>x.value===dayFilter))dayFilter='all';filter.value=dayFilter;filter.onchange=()=>{if(dirty){filter.value=dayFilter;setStatus('먼저 저장하거나 취소하세요.');return;}dayFilter=filter.value;renderRows();};}renderRows();
  if(snap.freshEpoch&&rows.length)renderRoute(p,rows,{start:snap.tripInfo.start,scope:snap.tripInfo.scope,weather:snap.tripInfo.status!=='여행완료',compactList:true});
  if(!hand())return;btn(p,'일정 추가',()=>{if(dirty){setStatus('먼저 저장하거나 취소하세요.');return;}edit.replaceChildren();scheduleForm(edit);});
  btn(p,'숙박·교통·예약·경유지 입력',()=>go('services','schedule'));
  const shift=add(p,'section');add(shift,'h3','시간 일괄 조정');const d=field(shift,'조정 일차','number',1),offset=field(shift,'시각 조정(분)','number',0),selection=add(shift,'div');let chosen=new Set(),preview=null;
  function choices(){selection.replaceChildren();chosen=new Set();preview=null;for(const r of rows.filter(x=>x.day===Number(d.value)&&x.locator?.kind==='single'&&x.time&&!x.timeFixed&&!x.done)){const label=add(selection,'label',r.time+' '+r.place+' '),c=add(label,'input');c.type='checkbox';c.onchange=()=>{c.checked?chosen.add(r.id):chosen.delete(r.id);preview=null;};}}
  d.oninput=choices;offset.oninput=()=>preview=null;choices();
  btn(shift,'이동시간 기준 미리보기',()=>{try{if(rows.some(r=>r.timestamp&&!Number.isInteger(r.day)))throw Error('기존 연결 일정의 현지 일차 확인 후 일괄 조정하세요.');preview=previewMovementShift(rows,{day:Number(d.value),selected:[...chosen],offset:Number(offset.value)});setStatus(preview.ok?(preview.patches.map(x=>x.fields.time).join(', ')+(preview.warnings.length?' · '+preview.warnings.map(x=>x.reason).join(', '):'')):preview.errors.map(x=>x.reason).join(', '));}catch(e){setStatus(e.message);}});
  btn(shift,'시각 조정 저장',()=>{if(dirty||!preview?.ok){setStatus('입력 저장/취소 및 미리보기 필요');return;}const patches=preview.patches;commit('shift',patches,opId=>api.applySchedulePatches(tripId,{patches,opId,expectedRevision:snap.revision}));});
 }
 async function renderServices(p){
  if(hand()){child=await mountIsolatedDomainEditor(add(p,'div'),{api,tripId,role:'master',makeOp,initialMode:entry,domainFilter:snap.freshEpoch&&['transport','stay','waypoint','reservation'].includes(entry)?entry:null,unified:true,onSaved:()=>{retry=null;}});return;}
  if(snap.role==='master'&&snap.privateRecords){for(const r of snap.privateRecords){add(p,'p',[r.kind,r.name??r.operator??r.type,r.reference,r.memo].filter(Boolean).join(' · '));}return;}
  for(const o of snap.projections){if(o.service&&(!snap.freshEpoch||entry==='route'||entry===o.service.kind))add(p,'p',o.service.name??o.service.kind);if(o.booking&&(!snap.freshEpoch||entry==='route'||entry==='reservation'))add(p,'p','예약 '+(o.booking.reference??'')+' '+(o.booking.amount??'미입력'));if(o.waypoint&&(!snap.freshEpoch||entry==='route'||entry==='waypoint'))add(p,'p','경유지 '+o.waypoint.name);}
 }
 async function renderExpense(p){add(p,'p','확정 실제 경비 '+amount(snap.extras.total));for(const c of snap.extras.costs)add(p,'p',c.title+' · '+amount(c.amount)+' · '+({confirmed:'확정',pending:'확인 대기',rejected:'반려'}[c.approval]??c.approval));
  await renderPersonal(p,'cost');
  if(snap.extras.closure?.closed||!snap.editable)return;
  const costId='x_'+makeOp();if(member()&&!snap.schedules.some(r=>r.locator?.kind==='single'&&r.budget>=1)){add(p,'p','예산이 등록된 세부 일정이 없어 회원 경비를 등록할 수 없습니다.');return;}if(hand()||member()){let getInput;const section=form(p,'경비 등록',b=>{const title=field(b,'경비 이름'),date=field(b,'지출일','date',snap.tripInfo.start),value=field(b,'금액','number'),link=member()?pickSchedule(b,'연결 일정',r=>r.budget>=1):null;if(link){const update=()=>{const r=snap.schedules.find(x=>x.id===link.value);date.value=r?dayDate(snap.tripInfo,r.day):'';};link.onchange=update;date.readOnly=true;update();}
   return getInput=()=>{if(!title.value.trim()||value.value==='')throw Error('경비 이름 및 금액 확인');return {title:title.value.trim(),date:date.value,amount:numeric(value),fx:null,...(link?{scheduleId:link.value}:{})};};},v=>{if(hand())saveExtras('cost',costId,{kind:'cost',...v,payerId:'master',approval:'confirmed',voided:false,reason:''});else commit('member-cost',v,opId=>api.saveMemberExpense(tripId,{expectedRevision:snap.revision,opId,expenseId:opId,input:v}));});
  if(member()){const pass=field(section,'대기 암호','password');pass.autocomplete='new-password';btn(section,'암호화 대기 보관',async()=>{if(busy||!active())return;if([...dirtyForms].some(x=>x!==section))return setStatus('다른 입력을 저장하거나 취소한 후 진행하세요.');let storage;lock(true);try{const input=getInput(),opId=stableOp('member-cost',input),req={expectedRevision:snap.revision,opId,expenseId:opId,input},e=await (snap.freshEpoch?sealFreshExpenseDraft({uid:snap.actorUid,role:snap.role,memberId:snap.memberId},tripId,snap.freshEpoch,req,pass.value):sealExpenseDraft({uid:snap.actorUid,role:snap.role,memberId:snap.memberId},tripId,req,pass.value));ensure();storage=await openIsolatedDraftStorage(snap.freshEpoch?{name:'tripoh-vnext-fresh-drafts-v2'}:{});ensure();const slot=await draftSlot(opId);ensure();await storage.putIfAbsent(slot,JSON.stringify(e));ensure();if(await storage.getItem(slot)!==JSON.stringify(e))throw Error('보관 확인 실패');clear();section.replaceChildren();add(section,'p','대기 자료 번호: '+opId);setStatus('암호화 대기 보관 완료 · 자료 관리에서 명시적으로 전송');}catch(e){setStatus('대기 보관 실패: '+e.message);}finally{pass.value='';storage?.close();lock(false);}});}
 }
 }
 async function renderSettlement(p){
  const x=snap.extras;add(p,'p','확정 경비 '+amount(x.total));add(p,'p',x.config?'공동정산 참여자 '+x.config.participants.length+'명':'공동정산 설정 미등록');add(p,'p',x.closure?.closed?'정산 확정':'미확정');
  if(x.settlement){add(p,'p','분류 미확인 '+x.settlement.unclassified.length+'건');add(p,'p','공금 잔액 '+amount(x.settlement.fundBalance));for(const b of x.settlement.balances){if(hand()||b.memberId===snap.memberId)add(p,'p',(b.memberId==='master'?'마스터':b.memberId)+' · 정산 잔액 '+amount(b.net));}}
  if(x.pending.length)add(p,'p','확인 대기 지출 '+x.pending.length+'건');
  if(!hand())return;
  if(x.closure?.closed){form(p,'정산 재개',b=>{const reason=field(b,'재개 사유');return ()=>reason.value.trim();},reason=>commit('reopen',reason,opId=>api.reopenExtras(tripId,{expectedRevision:snap.revision,opId,reason})));return;}
  if(!x.config){
   const roster=await api.readSettlementRoster(tripId);
   if(roster){add(p,'p','검증된 참가자 '+roster.participants.length+'명');btn(p,'검증 참가자로 정산 설정',()=>saveExtras('config','a_config',{kind:'accountConfig',participants:roster.participants,treasurerId:roster.treasurerId}));}
   else {add(p,'p','검증된 참가자 명단 필요');if(snap.freshEpoch&&api.listFreshParticipants&&api.provisionFreshRoster){
    const eligible=await api.listFreshParticipants({tripId,epoch:snap.freshEpoch}),section=add(p,'section');add(section,'h3','정산 참가자 지정');
    const picks=eligible.rows.map(r=>({c:field(section,r.name,'checkbox'),id:r.id})),treasurer=field(section,'총무','select');opt(treasurer,'','총무 없음');for(const r of eligible.rows)opt(treasurer,r.id,r.name);
    if(api.prepareFreshRosterRequest&&!eligible.rows.some(r=>r.id==='master'))opt(treasurer,'master','마스터(비참가 총무)');
    const selection=()=>picks.filter(x=>x.c.checked).map(x=>x.id);
    btn(section,'참가자 확인 저장',async()=>{if(busy||dirty||!active())return;const participants=selection();if(participants.length!==eligible.people)return setStatus('여행 인원과 참가자 수 확인');
     const needsTool=api.prepareFreshRosterRequest&&(participants.length>4||treasurer.value!==''&&!participants.includes(treasurer.value));
     if(needsTool){if(!confirm('관리자 명단 요청 파일만 준비할까요?'))return;lock(true);try{const request=await api.prepareFreshRosterRequest({tripId,epoch:snap.freshEpoch,participants,treasurerId:treasurer.value,confirmation:'PROVISION_VERIFIED_ROSTER'});ensure();downloadFreshAdminRequest(request);setStatus('관리자 명단 요청 준비 완료 · 실행 후 다시 조회하세요.');}catch(e){setStatus(e.message);}finally{lock(false);}return;}
     commit('roster',{participants,treasurerId:treasurer.value},()=>api.provisionFreshRoster({tripId,epoch:snap.freshEpoch,participants,treasurerId:treasurer.value}));});
   }}
  }
  for(const c of x.costs.filter(c=>c.approval==='pending'&&!c.voided&&!c.sourceId)){const row=add(p,'article');add(row,'p',c.title+' · '+amount(c.amount));for(const [approval,label] of [['confirmed','지출 승인'],['rejected','지출 반려']])btn(row,label,()=>{if(dirty){setStatus('먼저 입력을 저장하거나 취소하세요.');return;}saveExtras('approval',c.id,{...own(c),approval});});}
  if(!x.config)return;
  const cfg=x.config,people=[...new Set([...cfg.participants,...(cfg.treasurerId?[cfg.treasurerId]:[])])];
  const person=(b,label,ids)=>{const f=field(b,label,'select');for(const id of ids)opt(f,id,id==='master'?'마스터':id);return f;};
  for(const c of x.costs.filter(c=>!c.voided&&c.approval==='confirmed')){const old=x.classes.find(r=>r.expenseId===c.id);form(p,'경비 분류: '+c.title,b=>{const cat=field(b,'정산 분류','select');opt(cat,'','선택');opt(cat,'exclude','정산 제외');if(people.includes(c.payerId))opt(cat,'advance','공동비 선결제');if(cfg.treasurerId&&c.payerId===cfg.treasurerId){opt(cat,'commonFund','공금 공동비');opt(cat,'personalFund','공금 개인비');}cat.value=old?.category??'';const ben=person(b,'수혜 참가자',cfg.participants);const toggle=()=>ben.disabled=cat.value!=='personalFund';cat.onchange=toggle;toggle();if(old?.beneficiaryId)ben.value=old.beneficiaryId;return ()=>{if(!cat.value)throw Error('정산 분류 선택');return {kind:'classification',expenseId:c.id,category:cat.value,beneficiaryId:cat.value==='personalFund'?ben.value:''};};},v=>saveExtras('classification','c_'+c.id,v));}
  const transferId='t_'+makeOp();form(p,'정산 입출금',b=>{const kind=field(b,'입출금 유형','select');for(const [k,l] of [['contribution','회비 납부'],['refund','회비 환불'],['reimbursement','선결제 상환'],['personalRepayment','개인비 상환'],['direct','직접 송금']])opt(kind,k,l);const from=person(b,'참가자',people),to=person(b,'받는 참가자',people),value=field(b,'입출금 금액','number');const toggle=()=>to.disabled=kind.value!=='direct';kind.onchange=toggle;toggle();return ()=>{if(!value.value||numeric(value)<1||kind.value==='direct'&&from.value===to.value)throw Error('입출금 금액 및 상대 확인');return {kind:'transfer',transferKind:kind.value,amount:numeric(value),memberId:from.value,recipientId:kind.value==='direct'?to.value:'',voided:false,reason:''};};},v=>saveExtras('transfer',transferId,v));
  for(const t of x.transfers.filter(t=>!t.voided))add(p,'p',t.transferKind+' · '+amount(t.amount));
  add(p,'p','정산 확정은 서버의 신뢰 증명과 실제 잔액 확인이 필요합니다.');
  if(snap.freshEpoch&&api.inspectFreshSettlement)btn(p,'마감 전 서버 자료 확인',async()=>{
   if(busy||dirty||!active())return;lock(true);
   try{const v=await api.inspectFreshSettlement({tripId,epoch:snap.freshEpoch,expectedRevision:snap.revision});ensure();setStatus('사전 확인 · '+(v.arithmeticReady?'계산상 잔액 일치':'미정산 또는 미확인 지출 존재')+' · '+v.unpaid+'명 잔액 남음 · 최종 확정은 아직 차단');}
   catch(e){setStatus('사전 확인 실패: '+e.message);}finally{lock(false);}
  });
  if(snap.freshEpoch&&api.prepareFreshSettlementRequest)btn(p,'관리자 정산 확정 요청',async()=>{
   if(busy||dirty||!active()||!confirm('모든 참가자와 기기의 미전송 자료 및 실제 입출금을 확인했습니까? 관리자 도구용 요청 파일만 준비합니다.'))return;
   lock(true);try{const request=await api.prepareFreshSettlementRequest({tripId,epoch:snap.freshEpoch,expectedRevision:snap.revision,confirmation:'CONFIRM_GROUP_SETTLEMENT',offlineConfirmed:true});ensure();downloadFreshAdminRequest(request);setStatus('관리자 정산 요청 준비 완료 · 아직 미확정. 실행 후 다시 조회하세요.');}catch(e){setStatus(e.message);}finally{lock(false);}
  });
  if(snap.freshEpoch&&api.closeFreshSettlement)btn(p,'정산 확정',()=>{if(dirty||!confirm('현재 정산을 확정할까요?'))return;commit('close-settle',{},opId=>api.closeFreshSettlement({tripId,epoch:snap.freshEpoch,opId,expectedRevision:snap.revision}));});
 }
 async function renderOrders(p){for(const m of snap.extras.menus){const row=add(p,'article');add(row,'strong',m.name+' · '+amount(m.price));if((member()||hand())&&m.enabled){const orders=await api.readOrders(tripId,m.id),mine=orders.find(x=>x.id===(snap.role==='master'?'master':snap.memberId));const q=field(row,'주문 수량','number',mine?.qty??0);q.min='0';q.max='99';row.addEventListener('input',mark);btn(row,'주문 저장',()=>{try{const qty=numeric(q);commit('order',{menuId:m.id,qty},()=>api.saveOrder(tripId,m.id,qty));}catch(e){setStatus(e.message);}});}}
  const menuId='m_'+makeOp();if(hand())form(p,'메뉴 등록',b=>{const name=field(b,'메뉴명'),price=field(b,'단가','number'),target=pickSchedule(b,'연결 일정');return ()=>({kind:'menuItem',name:name.value.trim(),price:numeric(price),target:target.value,slot:'time',enabled:true,expenseId:''});},v=>saveExtras('menu',menuId,v));
 }
 async function renderChecks(p){for(const c of snap.extras.checks){const row=add(p,'article');add(row,'span',c.title+' · '+(c.done?'완료':'미완료'));if(hand()||member()&&c.assignee===snap.memberId)btn(row,c.done?'미완료로':'완료로',()=>{if(dirty){setStatus('입력 저장 또는 취소 후 진행하세요.');return;}if(hand())saveExtras('check',c.id,{...own(c),done:!c.done});else commit('assigned-check',{id:c.id,done:!c.done},opId=>api.setAssignedCheck(tripId,{expectedRevision:snap.revision,opId,checkId:c.id,done:!c.done}));});}
  await renderPersonal(p,'check');
  const checkId='k_'+makeOp();if(hand())form(p,'준비물 등록',b=>{const title=field(b,'준비물 이름');return ()=>({kind:'check',title:title.value.trim(),done:false,expenseId:''});},v=>saveExtras('check',checkId,v));
 }
 async function renderPersonal(p,kind){
  const rows=(await api.readPersonalExtras(tripId)).filter(x=>x.kind===kind),section=add(p,'section'),label=kind==='cost'?'개인 경비':'개인 준비물';add(section,'h3','내 '+label);
  for(const r of rows){const line=add(section,'article');add(line,'p',r.title+' · '+(kind==='cost'?amount(r.amount):r.done?'완료':'미완료'));if(kind==='check'&&snap.editable)btn(line,r.done?'개인 미완료로':'개인 완료로',()=>{if(dirty)return setStatus('먼저 입력을 저장하거나 취소하세요.');commit('personal-check',{id:r.id,revision:r.revision},()=>api.savePersonalExtra(tripId,r.id,{kind,title:r.title,done:!r.done},r.revision));});}
  if(!snap.editable)return;const edit=add(section,'div');btn(section,label+' 추가',()=>{if(dirty)return setStatus('먼저 입력을 저장하거나 취소하세요.');edit.replaceChildren();const key='p_'+makeOp();form(edit,label+' 등록',b=>{const title=field(b,label+' 이름'),date=kind==='cost'?field(b,'개인 지출일','date',snap.tripInfo.start):null,value=kind==='cost'?field(b,'개인 금액','number'):null;return ()=>{if(!title.value.trim()||value&&!value.value)throw Error('개인 자료 입력 확인');return kind==='cost'?{kind,title:title.value.trim(),date:date.value,amount:numeric(value),fx:null}:{kind,title:title.value.trim(),done:false};};},v=>commit('personal-'+kind,{key,v},()=>api.savePersonalExtra(tripId,key,v,0)));});
 }
 async function renderRecords(p){for(const r of snap.extras.records)add(p,'p',r.text);const recordId='r_'+makeOp();if(hand())form(p,'공용 여행 기록',b=>{const text=field(b,'기록 내용','textarea'),asset=field(b,'공용 사진 번호');return ()=>({kind:'record',text:text.value.trim(),asset:asset.value.trim(),expenseId:'',target:'',slot:''});},v=>saveExtras('record',recordId,v));
  const personal=await api.readPersonalExtras(tripId);add(p,'h3','내 개인 기록');for(const r of personal.filter(x=>x.kind==='record'))add(p,'p',r.text);
  const personalId='r_'+makeOp();if(snap.editable){let values;const section=form(p,'개인 기록 등록',b=>{const text=field(b,'개인 기록 내용','textarea');return values=()=>({kind:'record',text:text.value.trim(),asset:''});},v=>commit('personal-record',{personalId,v},()=>api.savePersonalExtra(tripId,personalId,v,0)));
  if(snap.freshEpoch&&api.queuePersonal){const pass=field(section,'개인 대기 암호','password');btn(section,'개인 기록 암호화 대기 보관',async()=>{if(busy||!active()||[...dirtyForms].some(x=>x!==section))return;let storage;lock(true);try{const v=values();if(!v.text)throw Error('기록 입력 확인');const envelope=await sealFreshPersonalDraft(snap.actorUid,tripId,snap.freshEpoch,personalId,v,0,pass.value);storage=await openIsolatedDraftStorage({name:'tripoh-vnext-fresh-drafts-v2'});await storage.putIfAbsent(await personalSlot(personalId),JSON.stringify(envelope));setStatus('개인 기록 대기 번호: '+personalId+' · 암호화 원본 보관');}catch(e){setStatus(e.message);}finally{pass.value='';storage?.close();lock(false);}});}
  }
  if(snap.freshEpoch&&api.readTripPhotos){const photos=add(p,'section');add(photos,'h3','여행 사진');for(const r of await api.readTripPhotos(tripId)){const line=add(photos,'article'),im=add(line,'img');im.src=r.image;im.alt=r.caption||'여행 사진';im.loading='lazy';im.width=Math.min(r.width,240);add(line,'p',r.caption);if(hand())btn(line,'사진 삭제',()=>{if(!dirty&&confirm('이 여행 사진만 삭제할까요?'))commit('photo-delete',{id:r.id},()=>api.deleteTripPhoto(tripId,r.id));});}if(hand()){const file=field(photos,'사진 파일','file'),caption=field(photos,'사진 설명');file.accept='image/*';btn(photos,'사진 저장',async()=>{if(busy||dirty||!active())return;try{const f=file.files?.[0];if(!f)throw Error('사진 선택');const v=await compressImage(f);ensure();await commit('photo',{caption:caption.value},()=>api.saveTripPhoto(tripId,{...v,caption:caption.value.trim()}));}catch(e){setStatus(e.message);}});}}

 }
 async function renderFreshControl(p){
  if(!snap.freshEpoch||snap.role!=='master'||!api.listFreshShares)return;
  const req=()=>({tripId,epoch:snap.freshEpoch}),section=add(p,'section');add(section,'h3','공유·게스트 관리');
  const state=await api.listFreshShares(req()),photos=await api.readTripPhotos(tripId);
  const showLink=(parent,kind,key)=>{const a=add(parent,'a',kind==='fresh-share'?'공유 링크 열기':'초대 링크 열기');a.href=new URL('#'+kind+'='+key,location.href);a.target='_blank';a.rel='noopener noreferrer';};
  for(const sh of state.shares){
   const row=add(section,'article');
   add(row,'p',sh.active?'활성 공유 · 사진 '+sh.photoCount+'장':sh.state==='pending'?'공유 준비 중 · '+sh.cursor+'/'+sh.total:sh.state==='stale'?'원본 변경 · 공유 중단':'철회한 공유');
   if(sh.active)showLink(row,'fresh-share',sh.key);
   if(sh.state==='pending'&&api.resumeFreshShare)btn(row,'공유 이어서 준비',()=>{if(!dirty&&confirm('앞서 선택한 일정과 사진을 같은 링크에서 공개할까요?'))commit('resume-share',{key:sh.key},()=>api.resumeFreshShare({...req(),shareToken:sh.key,confirmation:'RESUME_SELECTED_SHARE'}));});
   if(sh.active||sh.state==='pending'||sh.state==='stale')btn(row,'공유 철회',()=>{if(!dirty&&confirm('이 공유 링크를 철회할까요?'))commit('revoke-share',{key:sh.key},()=>api.revokeFreshShare({...req(),shareToken:sh.key}));});
   if(sh.state==='revoked'&&api.cleanupRevokedShare)btn(row,'철회 공유 복사본 정리',()=>{if(!dirty&&confirm('철회된 공개 일정·사진 복사본만 정리할까요? 원본과 게스트 기록은 보존됩니다.'))commit('cleanup-share',{key:sh.key},()=>api.cleanupRevokedShare({...req(),shareToken:sh.key,confirmation:'CLEANUP_REVOKED_PROJECTION'}));});
  }
  const picks=photos.map(x=>({id:x.id,c:field(section,'공개 사진 '+(x.caption||x.id),'checkbox')}));
  btn(section,'선택 범위 공개',()=>{if(dirty||!confirm('일정과 선택한 사진을 링크 소지자에게 공개할까요?'))return;const photoIds=picks.filter(x=>x.c.checked).map(x=>x.id);commit('share',{photoIds},()=>api.publishFreshShare({...req(),revision:snap.revision,photoIds,confirmation:'PUBLISH_SELECTED_SHARE'}));});
  for(const g of state.invites){const row=add(section,'article');add(row,'p',g.name+' · '+(!g.active?'철회':g.accepted?'수락':'대기'));if(g.active){showLink(row,'fresh-invite',g.key);btn(row,'게스트 철회',()=>{if(!dirty&&confirm('초대를 철회할까요?'))commit('guest-revoke',{key:g.key},()=>api.revokeGuestInvite(g.key));});if(hand())btn(row,'게스트 메뉴 연결',()=>{if(dirty)return;commit('guest-menu',{key:g.key},async()=>{for(const m of snap.extras.menus)await api.publishGuestMenu(tripId,g.key,m.id);});});}}
  if(hand()&&state.shares.some(x=>x.active)){const select=field(section,'게스트 공유 링크','select');for(const sh of state.shares.filter(x=>x.active))opt(select,sh.key,sh.key.slice(0,8));const name=field(section,'게스트 이름');btn(section,'게스트 초대 발급',()=>{if(dirty||!name.value.trim())return;commit('invite',{name:name.value,share:select.value},()=>api.createGuestInvite(tripId,select.value,name.value));});}
  if(api.exportFreshSnapshot&&api.restoreFreshSnapshot){const backup=add(p,'section');add(backup,'h3','서버 신뢰 백업·새 여행 복원');add(backup,'p','현재 격리 여행·본인 개인자료·사진만 포함. 복원은 별도 읽기 전용 여행으로 생성.');const pass=field(backup,'신뢰 백업 암호','password'),file=field(backup,'신뢰 백업 파일','file');file.accept='.json,application/json';btn(backup,'신뢰 백업 저장',async()=>{if(busy||dirty||!active())return;lock(true);try{const e=await api.exportFreshSnapshot({sourceTripId:tripId,pass:pass.value});ensure();const a=add(backup,'a','신뢰 백업 다운로드');a.download='TripOh-fresh-backup.json';a.href=URL.createObjectURL(new Blob([JSON.stringify({sourceTripId:tripId,envelope:e})],{type:'application/json'}));a.onclick=()=>setTimeout(()=>URL.revokeObjectURL(a.href),1000);setStatus('신뢰 백업 준비 완료');}catch(e){setStatus(e.message);}finally{pass.value='';lock(false);}});
   btn(backup,'새 잠금 여행 복원',async()=>{if(busy||dirty||!active()||!confirm('기존 여행은 유지하고 새 읽기 전용 여행을 만들까요?'))return;lock(true);try{const f=file.files?.[0];if(!f||f.size>10001500)throw Error('백업 파일 확인');const v=JSON.parse(await f.text());const out=await api.restoreFreshSnapshot({sourceTripId:v.sourceTripId,pass:pass.value,envelope:v.envelope,confirmation:'RESTORE_NEW_LOCKED_TRIP'});setStatus('새 잠금 여행 복원 완료: '+out.tripId);}catch(e){setStatus(e.message);}finally{pass.value='';lock(false);}});}
 }
 async function renderData(p){
  await renderFreshControl(p);
  if(snap.freshEpoch){const section=add(p,'section');add(section,'h3','오프라인 여행 보관');add(section,'p','일정 요약을 24시간 암호화 보관. 회원은 연결 일정의 경비 1건을 새로 보관할 수 있습니다. 현재 권한은 오프라인에서 확인할 수 없습니다.');const pw=field(section,'오프라인 보관 암호','password');pw.autocomplete='new-password';btn(section,'신규 일정 암호화 보관',async()=>{if(busy||dirty||!active())return;lock(true);try{await load();const code=await saveFreshOfflineView(snap,tripId,pw.value);ensure();add(section,'p','오프라인 보관 번호: '+code);setStatus('암호화 보관 완료');}catch(e){setStatus(e.message);}finally{pw.value='';lock(false);}});
   if(snap.editable&&api.syncPersonal){const code=field(section,'오프라인 보관 번호'),pass=field(section,'오프라인 대기 전송 암호','password');btn(section,'연결 시 대기 자동전송',async()=>{if(busy||dirty||!active())return;offlineCancel?.();const locator=code.value.trim();let secret=pass.value,armed=true;pass.value='';const expected=epoch;const current=()=>armed&&active()&&epoch===expected;const cancel=()=>{armed=false;window.removeEventListener('online',send);clearTimeout(timer);secret='';offlineCancel=null;};const send=async()=>{if(!current()||!secret)return cancel();if(busy||dirty){cancel();return setStatus('입력 중 · 자동 전송 취소');}window.removeEventListener('online',send);clearTimeout(timer);lock(true);try{await load();const out=await syncFreshOfflineRecords({locator,pass:secret,snap,tripId,api,isCurrent:current});setStatus('오프라인 대기 '+out.acknowledged+'건 서버 승인 · '+(out.blocked?'마감 후 경비 '+out.blocked+'건 전송 보류 · ':'')+'원본 보존');}catch(e){setStatus('오프라인 전송 실패 · 원본 보존: '+e.message);}finally{cancel();lock(false);}};const timer=setTimeout(()=>{cancel();setStatus('자동 전송 대기 만료');},5*60*1000);offlineCancel=cancel;if(navigator.onLine)await send();else{window.addEventListener('online',send,{once:true});setStatus('이 화면에서 5분간 연결 대기 · 암호 미저장');}});}}

  add(p,'p','격리 암호화 백업 · 복원 미리보기는 기존 DB를 변경하지 않습니다.');
  const scope=field(p,'백업 범위','select');if(snap.role==='master')opt(scope,'shared','공통 자료');opt(scope,'personal','내 개인자료');const pass=field(p,'백업 암호','password');pass.autocomplete='new-password';
  const file=field(p,'복원 파일','file');file.accept='.json,application/json';let result=add(p,'p');
  for(const e of [scope,file])e.addEventListener('change',()=>result.textContent='');pass.addEventListener('input',()=>result.textContent='');
  btn(p,'암호화 백업',async()=>{if(busy||dirty||!active())return;lock(true);try{const e=await api.exportArchive(tripId,scope.value,pass.value),a=add(p,'a','백업 파일 저장');a.download='TripOh-'+scope.value+'-backup.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(e)],{type:'application/json'}));a.onclick=()=>setTimeout(()=>URL.revokeObjectURL(a.href),1000);setStatus('암호화 백업 준비 완료');}catch(e){setStatus(e.message);}finally{pass.value='';lock(false);}});
  btn(p,'복원 미리보기',async()=>{if(busy||dirty||!active())return;result.textContent='';lock(true);setStatus('복원 미리보기 확인 중');try{const f=file.files?.[0];if(!f||f.size>10001000)throw Error('복원 파일 및 크기 확인');const v=await api.previewArchive(tripId,scope.value,pass.value,JSON.parse(await f.text()));if(v?.active!==false||v.overwrite!==false||v.archive?.scope!==scope.value)throw Error('비활성 복원 범위 확인');result.textContent='무결성 확인 · '+Object.keys(v.archive.data.items).length+'개 자료 · 기존 DB 변경 없음';setStatus('복원 미리보기 완료');}catch(e){setStatus('복원 미리보기 실패: '+e.message);}finally{pass.value='';lock(false);}});
  if(listTargets&&typeof api.copyOwnPersonalExtra==='function'){
   try{const [targets,personal]=await Promise.all([listTargets(),api.readPersonalExtras(tripId)]);ensure();
    const available=targets.filter(t=>t.id!==tripId&&!t.archived&&t.status!=='여행완료');
    if(available.length&&personal.length){
     form(p,'내 개인자료 복사',b=>{const item=field(b,'복사할 개인자료','select'),target=field(b,'대상 여행','select');opt(item,'','선택');opt(target,'','선택');for(const v of personal)opt(item,v.id,v.title??v.text??v.kind);for(const t of available)opt(target,t.id,t.name??t.id);const check=field(b,'원본은 유지하고 내 자료만 복사','checkbox');return ()=>{const v=personal.find(x=>x.id===item.value);if(!v||!target.value||!check.checked)throw Error('자료·대상과 원본 보존 확인');return {sourceTripId:tripId,targetTripId:target.value,itemId:v.id,expectedRevision:v.revision,confirmation:'COPY_OWN_PERSONAL_ITEM'};};},req=>commit('copy-own',req,()=>api.copyOwnPersonalExtra(req)));
    }
   }catch(e){ensure();add(p,'p','개인자료 복사 대상 확인 불가: '+e.message);}
  }
  if(snap.freshEpoch&&snap.editable&&api.syncPersonal){const id=field(p,'개인 기록 대기 번호'),pw=field(p,'개인 기록 대기 암호','password');btn(p,'개인 기록 대기 전송',async()=>{if(busy||dirty||!active())return;let storage;lock(true);try{storage=await openIsolatedDraftStorage({name:'tripoh-vnext-fresh-drafts-v2'});const raw=await storage.getItem(await personalSlot(id.value.trim()));if(!raw)throw Error('대기 자료 없음');const ack=await api.syncPersonal(tripId,pw.value,JSON.parse(raw));if(!ack.acknowledged)throw Error('서버 승인 미확인');setStatus('개인 기록 서버 승인 · 암호화 원본 보존');}catch(e){setStatus(e.message);}finally{pw.value='';storage?.close();lock(false);}});}
  if(member()){const draft=field(p,'대기 자료 번호'),draftPass=field(p,'대기 자료 암호','password');draftPass.autocomplete='new-password';btn(p,'대기 경비 전송',async()=>{if(busy||dirty||!active())return;let storage;lock(true);setStatus('대기 경비 전송 중');try{storage=await openIsolatedDraftStorage(snap.freshEpoch?{name:'tripoh-vnext-fresh-drafts-v2'}:{});const t=await storage.getItem(await draftSlot(draft.value.trim()));if(t===null)throw Error('대기 자료 없음');const ack=await api.syncExpense(tripId,draftPass.value,JSON.parse(t));if(ack?.acknowledged!==true)throw Error('서버 승인 미확인');setStatus('서버 승인 확인 · 암호화 원본 보존');}catch(e){setStatus('대기 경비 전송 실패 · 원본 보존: '+e.message);}finally{draftPass.value='';storage?.close();lock(false);}});}

 }
 async function draw(){offlineCancel?.();ensure();const stamp=++epoch;root.replaceChildren();title=add(root,'h2',snap.tripInfo.name??'여행');nav=add(root,'nav');for(const [key,label] of Object.entries(tabs)){if(snap.freshEpoch&&key==='services'){if(snap.editable)for(const [kind,name] of [['transport','교통'],['stay','숙박'],['waypoint','경유지'],['reservation','예약']]){const n=snap.projections.filter(o=>kind==='waypoint'?o.waypoint:kind==='reservation'?o.booking:o.service?.kind===kind).length;const b=btn(nav,name+' · '+(n?'입력됨':'미입력'),()=>go('services',kind));b.dataset.tab=key;b.dataset.kind=kind;b.disabled=busy||(tab===key&&entry===kind);}continue;}if(snap.freshEpoch&&!snap.editable&&key!=='schedule'&&key!=='expense'&&key!=='records'&&key!=='data')continue;const state=snap.freshEpoch?({expense:snap.extras.costs.length,settlement:!!snap.extras.config,orders:snap.extras.menus?.length,checks:snap.extras.checks?.length,records:snap.extras.records?.length})[key]:undefined;const b=btn(nav,state===undefined?label:label+' · '+(state?'입력됨':'미입력'),()=>go(key));b.dataset.tab=key;b.disabled=busy||key===tab;}status=add(root,'p');status.setAttribute('role','status');if(!snap.editable)setStatus('읽기 전용 여행');content=add(root,'main');content.inert=busy;nav.inert=busy;add(content,'h3',snap.freshEpoch&&tab==='services'?({transport:'교통',stay:'숙박',waypoint:'경유지',reservation:'예약'})[entry]??tabs[tab]:tabs[tab]);const actions=add(root,'div');btn(actions,'입력 취소 / 다시 조회',()=>reload());
  if(tab==='services')await renderServices(content);else await ({schedule:renderSchedule,expense:renderExpense,settlement:renderSettlement,orders:renderOrders,checks:renderChecks,records:renderRecords,data:renderData}[tab])(content);if(stamp!==epoch||!active())return;
 }
 async function go(next,initial='route'){if(busy||!active()||next===tab&&initial===entry)return;if(dirty||child&&!child.canLeave()){setStatus('저장 또는 입력 취소 후 이동하세요.');return;}lock(true);try{await load();clear();tab=next;entry=initial;await draw();}catch(e){content?.replaceChildren();setStatus(e.message);}finally{lock(false);}}
 async function reload(){if(busy||!active())return;if((dirty||child&&!child.canLeave())&&!confirmDiscard())return;lock(true);try{await load();clear();await draw();}catch(e){content?.replaceChildren();setStatus(e.message);}finally{lock(false);}}
 const hide=()=>{if(document.hidden)offlineCancel?.();},pagehide=()=>offlineCancel?.();document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',pagehide);
 function dispose(){offlineCancel?.();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',pagehide);if(disposed)return;disposed=true;epoch++;snap=null;owner=null;clear();root.replaceChildren();}
 try{await load();await draw();}catch(e){dispose();throw e;}return Object.freeze({canLeave:()=>disposed||!busy&&!dirty&&(!child||child.canLeave()),pauseConvenience:()=>offlineCancel?.(),dispose});
}
