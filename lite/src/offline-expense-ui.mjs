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
 add(d,'p','연결 일정의 신규 지출만 입력할 수 있습니다. 기기에 저장하면 같은 계정으로 온라인 이용할 때 자동으로 여행 기록에 추가됩니다.');
 const f=add(d,'form'),select=add(f,'select');select.setAttribute('aria-label','오프라인 연결 일정');
 for(const s of rows){const o=add(select,'option',s.day+'일차 · '+s.place+' · '+s.budgetCategory);o.value=s.id;}
 const amount=add(f,'input');amount.type='number';amount.min='0';amount.max='1000000000000';amount.step='1';amount.required=true;amount.inputMode='numeric';amount.setAttribute('aria-label','오프라인 지출 금액');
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
 async function refresh(){const latest=await still();const drafts=await listDrafts(latest.scope);if(!active()||!d.isConnected)return;out.replaceChildren();for(const r of drafts.filter(x=>x.kind==='expense-create'&&x.state!=='discarded'))add(out,'p',r.payload.place+' · '+r.payload.amount.toLocaleString('ko-KR')+'원 · '+(labels[r.state]??r.state));}
 f.onsubmit=async e=>{
  e.preventDefault();if(busy||!active())return;busy=true;b.disabled=true;select.disabled=true;amount.disabled=true;memo.disabled=true;
  const id=select.value,m=amount.value,n=memo.value;
  try{
   const latest=await still(),s=latest.payload.schedules.find(x=>x.id===id&&x.budget>=1&&x.budgetCategory);
   if(!s||m===''||!Number.isSafeInteger(Number(m))||Number(m)<0)throw Error('일정과 금액을 확인하세요.');
   await enqueueDraft(latest.scope,{kind:'expense-create',payload:{stage:'여행중',cat:s.budgetCategory,place:s.place,amount:Number(m),scheduleId:s.id,memo:n}},{opId});
   opId=crypto.randomUUID();amount.value='';memo.value='';status.textContent='기기 저장 완료 · 미전송';
   await refresh();
  }catch(e){status.textContent=e.message;}
  finally{busy=false;b.disabled=false;select.disabled=false;amount.disabled=false;memo.disabled=false;}
 };
 try{await refresh();}catch(e){status.textContent=e.message;}
 return {hasUnsaved:()=>busy||amount.value!==''||memo.value!==''};
}
