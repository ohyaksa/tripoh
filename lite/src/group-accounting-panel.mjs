import {integratedLedgerTotals} from './group-integrated-totals.mjs';
import {mountClosureControls} from './group-closure-ui.mjs';
import {settlementStatus} from './group-settlement-status.mjs';
import {PRIVATE_ARCHIVE_BYTES} from './private-ledger-archive.mjs';
import {buildGroupLedgerWorkbook,buildPrivateLedgerWorkbook,downloadLedgerWorkbook} from './group-ledger-export.mjs';
import {mountExpenseFx,expenseDisplay,appendExpenseFxDetails,createDeviceRateDefaults} from './expense-fx-ui.mjs';
import {expenseTags,mountLedgerTags,participantTone,renderCostGuide} from './group-ledger-colors.mjs';
import {mountGroupLedgerEditor} from './group-ledger-editor.mjs';
import {mountAccountingQuestions} from './group-accounting-ui.mjs';
import {projectGroupLedger} from './group-ledger-source.mjs';
const add=(p,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.append(e);return e;};
const won=v=>Number(v).toLocaleString('ko-KR')+'원';
const btn=(p,t,fn)=>{const b=add(p,'button',t);b.type='button';b.onclick=fn;return b;};
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const field=(p,label,type,value='')=>{const l=add(p,'label',label),e=add(l,'input');e.type=type;e.value=value;e.setAttribute('aria-label',label);return e;};
const choose=(p,label,items,value)=>{const l=add(p,'label',label),e=add(l,'select');e.setAttribute('aria-label',label);for(const [id,name] of items){const o=add(e,'option',name);o.value=id;}e.value=value;return e;};
const PREF='tripoh-private-spending-v1';
function preference(){try{return localStorage.getItem(PREF)==='on';}catch{return false;}}
function setPreference(on){try{localStorage.setItem(PREF,on?'on':'off');return true;}catch{return false;}}
export function mountGroupAccountingPanel(root,{api,trip,member,roster=[],masterParticipates=false,active=()=>true,readOnly=false,fxMode='auto',onReopened=null,allowFinalization=false,offlineScope=null,onLedger=()=>{}}){
 if(!api)return null;
 const host=add(root,'div');host.className='group-accounting-panel';renderCostGuide(host);
 const alive=()=>active()&&host.isConnected;
 const master=member.role==='master',actor=master?'master':member.memberId,ownName=member.accountingName||member.name||(master?'마스터':'본인');
 const rateDefaults=createDeviceRateDefaults(member.uid);let dirty=new Set(),busy=new Set();
 function mark(k,d){d?dirty.add(k):dirty.delete(k);host.dataset.accountingDirty=String(dirty.size>0);}
 async function work(k,scope,msg,fn){if(!alive()||busy.size)return;busy.add(k);host.dataset.accountingBusy='true';const controls=[...scope.querySelectorAll('button,input,select,textarea')],prior=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);try{await fn();}catch(e){if(alive())msg.textContent=e?.message??'저장 결과를 확인하세요.';}finally{busy.delete(k);host.dataset.accountingBusy='false';controls.forEach((c,i)=>c.disabled=prior[i]);}}
 if(master){
  const d=add(host,'details');add(d,'summary','우리 여행의 가계부 설정');const area=add(d,'div'),msg=add(d,'p');msg.setAttribute('role','status');
  let loaded=false;
  async function load(){if(loaded||!alive())return;loaded=true;msg.textContent='설정 확인 중';try{const c=await api.loadConfig(trip.id);if(!alive())return;msg.textContent='';area.replaceChildren();
   if(c?.locked||readOnly){add(area,'p',c?.locked?'공동정산을 시작한 여행입니다. 참가자와 방식은 보존합니다.':'완료된 여행 · 설정 조회만 가능합니다.');if(c)add(area,'small',c.participantIds.map(id=>c.labels[id]??id).join(' · '));return;}
   let policy=c?.policy??{shared:false,fund:false,personalFund:false};
   let selected=new Set(c?.participantIds??[]),treasurer=c?.treasurerId??'';
   const questionRoot=add(area,'div'),more=add(area,'div');btn(area,'설정 취소',()=>{if(busy.size)return;mark('config',false);loaded=false;void load();});
   const names=roster.map(m=>[m.memberId,m.name]);if(masterParticipates)names.unshift(['master',ownName]);
   function draw(){more.replaceChildren();if(!policy.shared){add(more,'small','기존 가계부를 그대로 사용합니다.');if(c)btn(more,'준비한 공동정산 설정 지우기',()=>work('config',area,msg,async()=>{if(!confirm('저장한 정산 준비 설정만 지울까요? 지출 기록은 그대로 유지합니다.'))return;await api.clearDraft(trip.id);if(!alive())return;mark('config',false);loaded=false;await load();msg.textContent='준비 설정을 지웠습니다.';}));return;}
    add(more,'strong','함께 여행할 사람을 선택하세요.');const count=add(more,'small');const updateCount=()=>count.textContent=selected.size+'명 선택 / 여행 인원 '+trip.people+'명';updateCount();
    for(const [id,name] of names){const l=add(more,'label'),box=add(l,'input');box.type='checkbox';box.checked=selected.has(id);box.setAttribute('aria-label',name+' 참가');l.append(document.createTextNode(' '+name));box.onchange=()=>{box.checked?selected.add(id):selected.delete(id);mark('config',true);updateCount();drawTreasurer();};}
    const troot=add(more,'div');
    function drawTreasurer(){troot.replaceChildren();const choices=[['','선택 안 함'],['master','마스터 (관리 담당)'],...names.filter(([id])=>id!=='master'&&selected.has(id))];if(!choices.some(([id])=>id===treasurer))treasurer='';const t=choose(troot,policy.fund?'회비를 관리할 총무':'정산 확인 담당자 (선택)',choices,treasurer);t.onchange=()=>{treasurer=t.value;mark('config',true);};}drawTreasurer();
    add(more,'small','설정을 먼저 저장하고 공동정산을 시작하세요. 시작 후 참가자와 정산 방식은 변경할 수 없습니다. 기존 지출은 그대로 보존하며 담당자가 별도로 분류합니다.');
    add(more,'small','인터넷이 없으면 기존 여행 지출만 기기에 저장합니다. 공동정산 분류·회비·입출금·확정은 온라인에서 이용하세요.');
    btn(more,'여행비 설정 저장',()=>work('config',area,msg,async()=>{await api.saveDraft(trip.id,{policy,participantIds:[...selected],treasurerId:treasurer});if(!alive())return;mark('config',false);loaded=false;await load();if(alive())msg.textContent='준비 설정 저장 완료 · 공동정산은 아직 시작하지 않았습니다.';}));
    if(c?.policy.shared&&api.activate){btn(more,'공동정산 시작',async()=>{let started=false;await work('activate',area,msg,async()=>{
     if(dirty.size)throw Error('변경한 설정 또는 입력 자료를 먼저 저장하거나 취소하세요.');
     if(!confirm('저장된 참가자 '+c.participantIds.length+'명과 정산 방식으로 공동정산을 시작할까요? 시작 후 설정은 고정되며 기존 지출은 복제하지 않고 별도로 분류합니다. 공동정산 작업은 온라인에서 진행합니다.'))return;
     if(!alive())return;const result=await api.activate(trip.id,{policy:c.policy,participantIds:c.participantIds.slice(),treasurerId:c.treasurerId});if(!result?.locked)throw Error('시작 결과를 확인할 수 없습니다. 설정을 다시 확인하세요.');started=true;
     if(!alive())return;mark('config',false);loaded=false;await load();if(alive())msg.textContent='공동정산 시작 완료 · 기존 지출은 분류 후 반영됩니다.';
    });if(started&&alive()){sharedLoaded=false;shared.open=true;await loadShared(true);}});}
   }
   mountAccountingQuestions(questionRoot,{value:policy,includePersonal:false,onChange:v=>{policy=v;mark('config',true);draw();}});draw();
  }catch(e){if(alive()){loaded=false;msg.textContent=e.message;btn(area,'다시 확인',load);}}}
  d.ontoggle=()=>{if(d.open)void load();};
 }
 // Shared editor only mounts for a locked config. Activation requires a saved draft and explicit master confirmation.
 const shared=add(host,'details');add(shared,'summary','함께 쓴 여행비');const sharedBody=add(shared,'div');let sharedLoaded=false;
 async function loadShared(force=false){if((!shared.open&&!force)||sharedLoaded||!alive())return;sharedLoaded=true;sharedBody.textContent='정산 자료 확인 중';try{const c=await api.loadConfig(trip.id);if(!alive())return;sharedBody.replaceChildren();if(!c?.locked){onLedger({state:'inactive'});add(sharedBody,'p','공동정산은 아직 시작하지 않았습니다. 기존 가계부를 이용하세요.');return;}onLedger({state:'loading'});if(!master&&!c.participantIds.includes(actor)&&actor!==c.treasurerId){onLedger({state:'restricted'});add(sharedBody,'p','이 공동 장부의 참가자 또는 담당자만 정산 자료를 볼 수 있습니다.');return;}
  const data=await api.listShared(trip.id),closure=api.loadClosure?await api.loadClosure(trip.id):null;if(!alive())return;onLedger({state:'ready',config:c,data,closure,totals:integratedLedgerTotals(c,data)});const projection=projectGroupLedger({config:c,legacyExpenses:data.legacyExpenses,classifications:data.classifications,sharedExpenses:data.expenses,transfers:data.transfers,expenseVoids:data.expenseVoids,transferVoids:data.transferVoids}),x=projection.result;add(sharedBody,'p','함께 쓴 돈 '+won(x.common));if(projection.voidedExpenseIds.length+projection.voidedTransferIds.length)add(sharedBody,'small','오입력으로 제외한 기록 '+(projection.voidedExpenseIds.length+projection.voidedTransferIds.length)+'건 · 원본 보존');if(projection.unclassifiedCount)add(sharedBody,'p','아직 분류하지 않은 기존 지출 '+projection.unclassifiedCount+'건 · 정산 금액은 잠정값입니다.');if(c.policy.fund){mountLedgerTags(sharedBody,[{tone:'common',label:'공금'}]);add(sharedBody,'p','남은 여행비 '+won(x.fundBalance));}for(const r of x.balances){const name=c.labels[r.memberId]??(r.memberId==='master'?'마스터':'정산 담당자');const row=add(sharedBody,'div');row.className='ledger-balance-row';mountLedgerTags(row,[{tone:participantTone(r.memberId),label:name}]);add(row,'span',r.net>0?won(r.net)+' 돌려받기':r.net<0?won(-r.net)+' 더 내기':'정산할 금액 없음');}const readiness=settlementStatus(projection),check=add(sharedBody,'div');if(closure)add(check,'strong',closure.state==='closed'?'최종 정산 확정 · 장부 변경 금지':'정산 확인 중 · 장부 변경 일시 중지');check.className='ledger-readiness';add(check,'strong',readiness.readyToClose?'정산 마감 준비 완료':readiness.calculationReady?'계산 확인 완료 · 실제 입출금 확인 필요':'정산 계산 확인 필요');for(const issue of readiness.issues)add(check,'small',issue.text+' '+issue.count+'건');if(readiness.negativeCash)add(check,'small','공금 잔액 부족 · 입출금 기록을 확인하세요.');if(readiness.unpaid)add(check,'small','주고받을 돈이 남은 참가자 '+readiness.unpaid+'명');if(!readiness.cashBalanced&&!readiness.negativeCash)add(check,'small','남은 공금을 확인하세요.');add(check,'small','기록 기준 계산 결과입니다. 실제 송금이나 정산 확정을 의미하지 않습니다.');if(allowFinalization)mountClosureControls(check,{api,trip,config:c,closure,readiness,actor,master,readOnly,active:alive,work,dirty:()=>dirty.size>0,reload:async()=>{sharedLoaded=false;await loadShared();},onReopened,offlineScope});if(master||actor===c.treasurerId){const status=add(sharedBody,'p');status.setAttribute('role','status');btn(sharedBody,'공동 정산 Excel 저장',()=>work('shared-export',sharedBody,status,async()=>{if(dirty.size)throw Error('입력 중인 자료를 먼저 저장하거나 취소하세요.');if(!confirm('공동 정산 보고서를 기기에 저장할까요? 개인 가계부는 포함하지 않습니다.'))return;const cfg=await api.loadConfig(trip.id),latest=await api.listShared(trip.id);if(!alive())return;if(!cfg?.locked||!(master||actor===cfg.treasurerId))throw Error('정산 권한 확인');downloadLedgerWorkbook(buildGroupLedgerWorkbook({trip,config:cfg,data:latest}),'TripOh-group-ledger.xlsx');status.textContent='공동 정산 Excel 저장 완료 · 백업 파일은 아닙니다.';}));}mountGroupLedgerEditor(sharedBody,{api,trip,config:c,data,actor,master,readOnly:readOnly||!!closure,active:alive,work,mark,rateDefaults,fxMode,reload:async()=>{sharedLoaded=false;await loadShared();}});
 }catch(e){if(alive()){sharedLoaded=false;onLedger({state:'error'});sharedBody.textContent=e.message;btn(sharedBody,'다시 확인',()=>loadShared(true));}}}
 host.loadLedgerSummary=()=>loadShared(true);shared.ontoggle=()=>{if(shared.open)void loadShared();};
 if(!master||masterParticipates){
  const d=add(host,'details');add(d,'summary','나만의 가계부');add(d,'small','내가 따로 쓴 돈은 나만 볼 수 있어요. 공동 여행비에는 포함되지 않습니다.');
  const l=add(d,'label'),enable=add(l,'input');enable.type='checkbox';enable.checked=preference();enable.setAttribute('aria-label','내 개인지출 기록');enable.disabled=readOnly;l.append(document.createTextNode(' 내가 따로 쓴 돈도 기록할래요'));
  const msg=add(d,'p');msg.setAttribute('role','status');const rows=add(d,'div'),editor=add(d,'div');let cached=null,editing=null;
  async function load(){const data=await api.listPrivate(trip.id);if(!alive())return;cached=data;drawRows();}
  function drawRows(){rows.replaceChildren();if(!cached)return;const live=cached.filter(r=>!r.archived).sort((a,b)=>b.date.localeCompare(a.date));mountLedgerTags(rows,expenseTags('personal',{ownerId:actor,name:()=>ownName}));add(rows,'strong','내가 따로 쓴 돈 '+won(live.reduce((s,r)=>s+r.amount,0)));btn(rows,'내 개인지출 Excel 저장',()=>work('private-export',d,msg,async()=>{if(dirty.size)throw Error('입력 중인 기록을 먼저 저장하거나 취소하세요.');if(!confirm('본인 개인지출만 기기에 저장할까요?'))return;const records=await api.listPrivate(trip.id);if(!alive())return;downloadLedgerWorkbook(buildPrivateLedgerWorkbook({trip,ownerName:ownName,records}),'TripOh-my-expenses.xlsx');msg.textContent='내 개인지출 Excel 저장 완료 · 백업 파일은 아닙니다.';}));if(!live.length)add(rows,'small','아직 기록이 없습니다.');for(const r of live){const a=add(rows,'article');mountLedgerTags(a,expenseTags('personal',{ownerId:actor,name:()=>ownName}));add(a,'strong',r.place+' · '+expenseDisplay(r));appendExpenseFxDetails(a,r);add(a,'small',r.date);if(r.memo)add(a,'p',r.memo);if(!readOnly&&enable.checked)btn(a,'수정',()=>open(r));}
   if(!readOnly&&enable.checked)btn(rows,'나만 쓴 돈 입력',()=>open(null));
  }
  function open(r){if(editing!==null||dirty.has('private'))return;editing=r?.id??'new';mark('private',true);editor.replaceChildren();const f=add(editor,'div'),date=field(f,'사용 날짜','date',r?.date??today()),place=field(f,'어디에 썼나요?','text',r?.place??''),amount=field(f,'내가 쓴 금액 (원)','number',r?.amount??'');amount.min='0';amount.step='1';amount.inputMode='numeric';const memo=field(f,'메모 (선택)','text',r?.memo??'');const fxControl=mountExpenseFx(f,{trip,existing:r,amountField:amount,defaults:rateDefaults,mode:fxMode,active:alive});
   btn(f,'개인지출 저장',()=>work('private',d,msg,async()=>{if(amount.value==='')throw Error('금액을 입력하세요.');const v=fxControl.prepare();await api.savePrivate(trip.id,{date:date.value,place:place.value,amount:v?.amount??Number(amount.value),memo:memo.value,...(v?{fx:v.fx}:{})},r?.id??null);await fxControl.afterSave(v);if(!alive())return;editing=null;mark('private',false);editor.replaceChildren();msg.textContent='내 기록 저장 완료';try{await load();}catch{msg.textContent='저장 완료 · 목록은 다시 열어 확인하세요.';cached=null;}}));
   btn(f,'취소',()=>{editing=null;mark('private',false);editor.replaceChildren();});
  }
  enable.onchange=()=>{if(editing!==null){enable.checked=!enable.checked;msg.textContent='입력 중인 기록을 먼저 저장하거나 취소하세요.';return;}if(!setPreference(enable.checked)){enable.checked=!enable.checked;msg.textContent='기기 설정을 저장하지 못했습니다.';}drawRows();};
  if(api.privateArchive){const backup=add(d,'details');add(backup,'summary','내 개인 가계부 백업·복원');add(backup,'small','본인 계정과 같은 여행에서만 사용합니다. 파일에는 개인지출과 계정 식별 정보가 포함됩니다. 복원은 기록별로 완료되며 중단 시 같은 파일로 이어서 실행합니다.');
   btn(backup,'내 개인지출 JSON 백업',()=>work('private-backup',d,msg,async()=>{if(dirty.size)throw Error('입력 중인 기록을 먼저 저장하거나 취소하세요.');if(!confirm('본인 개인 가계부 백업을 기기에 저장할까요?'))return;const a=await api.privateArchive.export(trip.id,{active:alive});if(!alive())return;const url=URL.createObjectURL(new Blob([JSON.stringify(a,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='TripOh-my-expenses-backup.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);msg.textContent='내 개인 가계부 백업 저장 완료';}));
   if(!readOnly){const file=add(backup,'input');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','내 개인 가계부 백업 파일');let candidate=null;const report=add(backup,'p');const restore=btn(backup,'누락된 내 기록 복원',async()=>{await work('private-restore',d,msg,async()=>{if(dirty.size||!candidate)throw Error('복원할 파일과 입력 상태를 확인하세요.');if(!confirm('기존 기록은 그대로 두고 누락된 본인 기록만 복원할까요? 중단 시 같은 파일로 이어서 복원할 수 있습니다.'))return;const result=await api.privateArchive.restore(trip.id,candidate,'RESTORE_OWN_MISSING_ONLY',{active:alive,onProgress:({restored,identical,total})=>{if(alive())report.textContent='복원 확인 '+(restored+identical)+' / '+total+'건';}});if(!alive())return;candidate=null;file.value='';report.textContent='';restore.disabled=true;msg.textContent='내 기록 복원 완료 · 누락 '+result.restored+'건, 동일 '+result.identical+'건';await load();});if(alive())restore.disabled=!candidate;});restore.disabled=true;
    file.onchange=async()=>{candidate=null;restore.disabled=true;report.textContent='';if(!file.files?.[0]||busy.size)return;const selected=file.files[0];await work('private-inspect',d,msg,async()=>{if(selected.size>PRIVATE_ARCHIVE_BYTES)throw Error('개인 백업은 4MB 이하만 검사합니다.');const a=JSON.parse(await selected.text()),plan=await api.privateArchive.inspect(trip.id,a,{active:alive});if(!alive()||file.files?.[0]!==selected)return;report.textContent='누락 '+plan.missing+'건 · 동일 '+plan.identical+'건 · 충돌 '+plan.conflicts+'건';if(plan.conflicts){report.textContent+=' · 기존 기록과 다르므로 복원하지 않습니다.';return;}if(plan.blocked){report.textContent+=' · '+plan.blocked;return;}candidate=a;});if(alive())restore.disabled=!candidate;};
   }
  }
  d.ontoggle=()=>{if(d.open&&cached===null&&!busy.size)void work('read',d,msg,load);};
 }
 return host;
}
