// RC4 projections only. No status writes, inferred bookings or personal ledger reads.
import {tripDay,orderedSchedules} from './travel-home.mjs';
import {timed} from './preference-timeline.mjs';
import {listDrafts} from './offline-queue.mjs';
import {iconButton} from './ui-icons.mjs';

const won=n=>Number(n).toLocaleString('ko-KR')+'원';
function add(parent,tag,label){
 const el=document.createElement(tag);
 if(label!==undefined)el.textContent=label;
 parent.append(el);
 return el;
}
export function phaseFacts({schedules,expenses,extras={}}){
 const rows=orderedSchedules(schedules),live=expenses.filter(x=>!x.archived);
 const checks=extras.checks??[],reservation=checks.filter(c=>c.major==='etc');
 const progress=list=>list.filter(c=>c.done===true).length+'/'+list.length;
 const review=live.filter(e=>!e.cat||!e.amount||e.fx?.payment?.method==='card'&&e.fx.payment.billedKrw===null);
 return {
  checks:progress(checks),personal:progress(extras.personal??[]),reservation:progress(reservation),
  reviewIds:new Set(review.map(e=>e.id)),fixed:rows.filter(s=>s.timeFixed).length,
  untimed:rows.filter(s=>!timed(s)).length,visited:rows.filter(s=>s.done===true).length,
  memos:rows.filter(s=>s.memo).length
 };
}

export function pendingFacts(rows){
 const open=rows.filter(r=>!['discarded','confirmed'].includes(r.state));
 return {expenses:open.filter(r=>r.kind==='expense-create').length,
  notes:open.filter(r=>r.kind==='guide-note-edit').length,
  shares:rows.filter(r=>r.state==='confirmed'&&r.receipt?.sharePending).length};
}
export function phaseLink(parent,icon,title,go){
 const b=add(parent,'button');b.type='button';iconButton(b,icon,title,title);
 b.onclick=go;return b;
}
export function reveal(el){
 if(!el)return;
 for(let p=el;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
 el.scrollIntoView({block:'start',behavior:'instant'});
 el.tabIndex=-1;el.focus({preventScroll:true});
}
export function mountTripWrap(root,{facts,summary,trip,count,total,complete,scope,session,sync,showSync=()=>reveal(sync),active,accounting}){
 const box=add(root,'section');box.className='phase-summary trip-wrap';
 add(box,'strong',complete?'여행 결산':'여행 기간 종료 · 마무리 확인');
 const record=add(box,complete?'strong':'small',total+'일 · 일정 '+count+'건 · 방문 완료 '+facts.visited+'건 · 일정 메모 '+facts.memos+'건');if(complete){record.className='completed-record-summary';record.style.display='block';add(box,'h3','최종 여행경비 · 정산');}
 const comparison=add(box,complete?'strong':'small'),review=add(box,'small'),settlement=add(box,complete?'strong':'small');if(complete){comparison.style.display='block';settlement.style.display='block';}
 if(!complete&&facts.reviewIds.size)add(box,'small','기존 지출 확인 '+facts.reviewIds.size+'건 · 0원, 분류 누락 또는 카드 청구 미확정');
 let pending='';
 if(sync&&scope){
  const report=add(box,'small');let seq=0;
  const update=async()=>{
   const stamp=++seq;pending=report.textContent='이 기기 미전송 기록 확인 중';
   try{
    if((await session()).uid!==scope.localId)throw Error();
    const x=pendingFacts(await listDrafts({...scope,tripId:trip.id}));
    if(stamp!==seq||!active()||!box.isConnected)return;
    pending=report.textContent='이 기기 미전송·미확인 지출 '+x.expenses+'건 · 메모 '+x.notes+'건'+(x.shares?' · 공유 갱신 대기 '+x.shares+'건':'');
   }catch{if(stamp===seq)pending=report.textContent='이 기기 미전송 기록 확인 불가';}
  };
  sync.addEventListener('tripoh-expense-sync',update);
  sync.addEventListener('tripoh-outbox-change',update);
  sync.addEventListener('toggle',()=>{if(!sync.open)void update();});
  void update();
 }
 const actions=add(box,'div');actions.className='phase-actions';
 if(sync)phaseLink(actions,'refresh','미전송 확인',showSync);
 function ledger({state,closure,totals}){
  const ready=state==='ready',amount=ready?totals.combined:summary.actual;
  const balance=summary.budget-amount;
  comparison.textContent='예산 '+won(summary.budget)+' · '+(ready?'통합 지출 ':state==='inactive'?'실제 지출 ':'기존 지출 ')+won(amount)
   +' · '+(balance<0?'초과 ':'잔액 ')+won(Math.abs(balance));
  review.textContent=ready?'미분류 '+totals.unclassified+'건 · 대납 대기 '+totals.pending+'건 · 카드 미확정 '+totals.estimated+'건':'';
  settlement.textContent=ready?(closure?.state==='closed'?'공동 정산 확정':closure?'공동 정산 확인 중':'공동 정산 미확정'):
   ({inactive:'공동 정산 미사용',restricted:'공동 장부 조회 권한 없음',error:'공동 장부 확인 실패'}[state]??'공동 장부 확인 중');
 }
 ledger({state:accounting?'loading':'inactive'});
 return {actions,ledger,warning:()=>[review.textContent,settlement.textContent,pending].filter(Boolean).join('\n')};
}

// Keep the numeric input for existing clients, with a synchronized dated picker.
export function mountDayPicker(input,start){
 const grid=input.parentElement.parentElement;
 const line=add(grid,'div');line.className='day-picker';
 grid.classList.add('schedule-timing');
 grid.insertBefore(line,grid.children[1]);
 const select=add(line,'select');select.setAttribute('aria-label','일정 날짜 선택');
 for(let i=1;i<=Number(input.max);i++)add(select,'option',i+'일차 · '+tripDay(start,i)).value=String(i);
 select.disabled=input.readOnly;
 select.onchange=()=>{
  input.value=select.value;input.dispatchEvent(new Event('input',{bubbles:true}));
 };
 const sync=()=>{select.value=input.value;};
 input.addEventListener('input',sync);sync();
}
