import {mountWonInput,readWon,setWon} from './money-input.mjs';
import {FX_CURRENCIES,FX_METHODS,parseForeignAmount,parseDisplayRate,displayRateUnit,reviseFx,settlementKrw,foreignDisplay,formatAppliedRate} from './expense-fx.mjs';
import {snapshotScopeKey} from './offline-policy.mjs';
// V46.3 offline linked expense entry. Local draft only; never sends data.
import {readActiveOfflineSnapshot} from './offline-store.mjs';
import {enqueueDraft,listDrafts} from './offline-queue.mjs';
const add=(p,tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;p.append(e);return e;};
const labels={queued:'기기 저장 · 미전송',sending:'전송 결과 확인 필요',uncertain:'서버 저장 미확인',conflict:'충돌 · 검토 필요',rejected:'권한 또는 입력 확인 필요',confirmed:'서버 저장 확인',discarded:'취소'};
export async function mountOfflineExpense(root,value,{active=()=>true}={}){
 if(value.kind!=='member'||value.payload.expenseInput!==true||!value.scope)return;
 const rows=value.payload.schedules.filter(s=>s.id&&s.budget>=1&&s.budgetCategory);
 if(!rows.length)return;
 const d=add(root,'details');add(d,'summary','오프라인 지출 입력 · 기기 저장');
 add(d,'p','연결 일정의 신규 지출을 기존 여행 가계부에 기록합니다 (개인 전용 아님). 같은 계정으로 온라인 이용 시 전송하며, 정산 확인·확정 중이면 기기에 보관합니다. 공동정산 사용 시 담당자가 별도로 분류합니다.');
 const f=add(d,'form'),select=add(f,'select');select.setAttribute('aria-label','오프라인 연결 일정');
 for(const s of rows){const o=add(select,'option',s.day+'일차 · '+s.place+' · '+s.budgetCategory);o.value=s.id;}
 const amount=add(f,'input');amount.required=true;mountWonInput(amount);amount.setAttribute('aria-label','오프라인 지출 금액');
 // Offline FX deliberately uses a user-confirmed rate; no external network access.
 let fx=null;
 if(['overseas','global'].includes(value.payload.trip.scope)){
  const box=add(f,'details');add(box,'summary','외화로 결제했어요');
  const l=add(box,'label'),enabled=add(l,'input');enabled.type='checkbox';enabled.setAttribute('aria-label','오프라인 외화 원본 기록');l.append(document.createTextNode(' 외화 금액도 기록하기'));
  const fields=add(box,'div');fields.hidden=true;
  const choice=(label,items)=>{const l=add(fields,'label',label),e=add(l,'select');e.setAttribute('aria-label',label);for(const [v,t] of items){const o=add(e,'option',t);o.value=v;}return e;};
  const number=(label)=>{const l=add(fields,'label',label),e=add(l,'input');e.type='number';e.step='any';e.min='0';e.inputMode='decimal';e.setAttribute('aria-label',label);return e;};
  const currency=choice('오프라인 결제 통화',[['','통화 선택'],...FX_CURRENCIES.map(c=>[c,c])]);
  const names={cash:'현금',toss:'토스뱅크 외화',travelwallet:'트래블월렛',card:'신용·체크카드',other:'기타'};
  const method=choice('오프라인 결제수단',FX_METHODS.map(m=>[m,names[m]]));
  const foreign=number('오프라인 외화 금액'),rate=number('오프라인 적용 환율 (원)');
  const hint=add(fields,'small','인터넷 없이 기록하는 중입니다. 알고 계신 환율을 직접 입력하세요. 카드 실제 청구액은 온라인에서 확인 후 수정할 수 있습니다.');
  const result=add(fields,'small');result.setAttribute('aria-live','polite');
  let original='';
  const controls=[enabled,currency,method,foreign,rate];
  const prepare=()=>{if(!enabled.checked)return null;const c=currency.value;const p={currency:c,foreignMinor:parseForeignAmount(foreign.value,c),method:method.value,rateMicros:parseDisplayRate(rate.value,c),source:'manual',rateDate:'',billedKrw:null};const data=reviseFx(null,p);return {fx:data,amount:settlementKrw(data.payment)};};
  function update(){fields.hidden=!enabled.checked;amount.readOnly=enabled.checked;if(!enabled.checked){result.textContent='';return;}hint.textContent=(currency.value?displayRateUnit(currency.value)+' '+currency.value+'당 원화 환율을 입력하세요. ':'통화를 선택하세요. ')+'인터넷 없이 직접 입력하는 환율입니다.';try{const v=prepare();setWon(amount,v.amount);result.textContent=foreignDisplay(v.fx.payment)+' · '+v.amount.toLocaleString('ko-KR')+'원 · '+formatAppliedRate(v.fx.payment);}catch(e){amount.value='';result.textContent=e.message;}}
  enabled.onchange=()=>{if(enabled.checked)original=amount.value;else amount.value=original;update();};currency.onchange=()=>{rate.value='';update();};method.onchange=foreign.oninput=rate.oninput=update;
  fx={prepare,dirty:()=>enabled.checked,lock:v=>controls.forEach(e=>e.disabled=v),reset(){enabled.checked=false;currency.value='';foreign.value='';rate.value='';original='';update();}};
 }
 const memo=add(f,'textarea');memo.maxLength=2000;memo.setAttribute('aria-label','오프라인 지출 메모');
 const b=add(f,'button','지출 기기에 저장');b.type='submit';
 const status=add(d,'p');status.setAttribute('role','status');const out=add(d,'div');
 let busy=false,opId=crypto.randomUUID();
 const still=async()=>{
  if(!active()||!d.isConnected)throw Error('여행 화면이 변경되었습니다.');
  const latest=await readActiveOfflineSnapshot(Date.now());
  if(!latest.ok||latest.generation!==value.generation||latest.downloadedAt!==value.downloadedAt||snapshotScopeKey(latest.scope)!==snapshotScopeKey(value.scope)||latest.kind!=='member'||latest.payload.expenseInput!==true||!active()||!d.isConnected)throw Error('오프라인 이용 범위를 다시 확인하세요.');
  return latest;
 };
 async function refresh(){const latest=await still();const drafts=await listDrafts(latest.scope);if(!active()||!d.isConnected)return;out.replaceChildren();for(const r of drafts.filter(x=>x.kind==='expense-create'&&x.state!=='discarded'))add(out,'p',r.payload.place+' · '+(r.payload.fx?foreignDisplay(r.payload.fx.payment)+' · ':'')+r.payload.amount.toLocaleString('ko-KR')+'원 · '+(labels[r.state]??r.state));}
 f.onsubmit=async e=>{
  e.preventDefault();if(busy||!active())return;busy=true;b.disabled=true;select.disabled=true;amount.disabled=true;memo.disabled=true;fx?.lock(true);
  const id=select.value,m=amount.value,n=memo.value;
  try{
   const foreign=fx?.prepare();const latest=await still(),s=latest.payload.schedules.find(x=>x.id===id&&x.budget>=1&&x.budgetCategory);
   if(!s)throw Error('일정을 확인하세요.');const krw=readWon(amount);
   await enqueueDraft(latest.scope,{kind:'expense-create',payload:{...(latest.payload.trip.routeRevision?{routeRevision:latest.payload.trip.routeRevision,recordRevision:1,destinationId:s.destinationId??null,visitId:s.visitId??null}:{}),stage:'여행중',cat:s.budgetCategory,place:s.place,amount:foreign?.amount??krw,scheduleId:s.id,memo:n,...(foreign?{fx:foreign.fx}:{})}},{opId});
   opId=crypto.randomUUID();fx?.reset();amount.value='';memo.value='';status.textContent='기기 저장 완료 · 미전송';
   await refresh();
  }catch(e){status.textContent=e.message;}
  finally{busy=false;b.disabled=false;select.disabled=false;amount.disabled=false;memo.disabled=false;fx?.lock(false);}
 };
 try{await refresh();}catch(e){status.textContent=e.message;}
 return {hasUnsaved:()=>busy||amount.value!==''||memo.value!==''||fx?.dirty()===true};
}
