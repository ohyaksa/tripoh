import {categoryIcon} from './ui-icons.mjs';
import {orderedSchedules} from './travel-home.mjs';
import {category} from './core.mjs';
const excluded=new Set(['쇼핑','지인 선물비용','타인 물건 구입비용']),mixed=new Set(['쇼핑·기념품','기념품·쇼핑']);
const amount=(x,k)=>Number.isSafeInteger(x[k])&&x[k]>=0?x[k]:0;
const sum=(a,k)=>a.reduce((n,x)=>n+amount(x,k),0);
export function ledgerStats(schedules,expenses,categories,people){
 const ss=schedules.filter(x=>x.archived!==true),es=expenses.filter(x=>x.archived!==true),budget=sum(ss,'budget'),actual=sum(es,'amount');
 const names=[...new Set([...categories,...ss.map(s=>category(s.budgetCategory)||'기타비용'),...es.map(e=>category(e.cat)||'기타비용')])];
 const rows=names.map(name=>{const plans=ss.filter(s=>(category(s.budgetCategory)||'기타비용')===name&&amount(s,'budget')>0),paid=es.filter(e=>(category(e.cat)||'기타비용')===name&&amount(e,'amount')>0),b=sum(plans,'budget'),a=sum(paid,'amount');return {name,budget:b,actual:a,difference:b-a,budgetCount:plans.length,actualCount:paid.length,budgetPct:budget?100*b/budget:0,actualPct:actual?100*a/actual:0,plans,paid};});
 const pureBudget=rows.some(r=>mixed.has(r.name)&&r.budget>0)?null:rows.filter(r=>!excluded.has(r.name)).reduce((n,r)=>n+r.budget,0);
 const pureActual=rows.some(r=>mixed.has(r.name)&&r.actual>0)?null:rows.filter(r=>!excluded.has(r.name)).reduce((n,r)=>n+r.actual,0);
 return {budget,actual,difference:budget-actual,pureBudget,pureActual,perPerson:Number.isInteger(people)&&people>0&&pureActual!==null?pureActual/people:null,rows};
}
const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=String(s);p.append(e);return e;};
const won=n=>n===null?'분류 확인 필요':Math.round(n).toLocaleString('ko-KR')+'원';
const dateFor=(start,day)=>{const d=new Date(start+'T00:00:00Z');if(!Number.isInteger(day)||day<1||!Number.isFinite(d.getTime()))return '';d.setUTCDate(d.getUTCDate()+day-1);return d.toISOString().slice(0,10);};
export function expenseWhen(e,byId,start){const linked=byId.get(e.scheduleId);const explicit=e.spentDate||'';const fallback=linked?dateFor(start,linked.day):'';const date=explicit||fallback||'';const time=e.spentTime||(!explicit?linked?.time||'':'');const label=[date||e.stage||'일자 미확인',time].filter(Boolean).join(' ')+(explicit?'':fallback?' (연결 일정 기준)':'');return {date,time,label};}
export function sortExpenses(rows,byId,start){const rank=e=>e.stage==='여행전'?0:e.stage==='여행후'?2:1;return rows.slice().sort((a,b)=>{const x=expenseWhen(a,byId,start),y=expenseWhen(b,byId,start);return rank(a)-rank(b)||(x.date||'9999-99-99').localeCompare(y.date||'9999-99-99')||x.time.localeCompare(y.time)||String(a.id??'').localeCompare(String(b.id??''));});}
export function renderLedger(root,schedules,expenses,categories,trip,{showPerPerson=true}={}){
 const all=ledgerStats(schedules,expenses,categories,trip.people),byId=new Map(schedules.map(s=>[s.id,s]));add(root,'h3','여행비용 통계');const mode=add(root,'select');mode.setAttribute('aria-label','비용 보기');for(const [k,l] of [['all','모든 비용 보기'],['pure','순수 여행비용 보기']]){const o=add(mode,'option',l);o.value=k;}const summary=add(root,'p');if(showPerPerson)add(root,'p','1인당 순수 지출 평균 '+won(all.perPerson)+' (정산 금액 아님)');
 const sort=add(root,'select');sort.setAttribute('aria-label','통계 정렬');for(const [k,l] of [['category','카테고리 항목별 보기'],['actual','실제 지출 큰 순'],['budget','예산 큰 순']]){const o=add(sort,'option',l);o.value=k;}
 const label=add(root,'label'),zero=add(label,'input');zero.type='checkbox';label.append(document.createTextNode(' 0원 금액 포함 전체보기'));const chart=add(root,'div');
 const sortedExpenses=es=>sortExpenses(es,byId,trip.start);
 function render(){chart.replaceChildren();const pure=mode.value==='pure';if(pure&&(all.pureBudget===null||all.pureActual===null)){summary.textContent='순수 여행비용: 기존 혼합 분류를 확인하세요.';return;}const ss=schedules.filter(x=>!x.archived&&(!pure||!excluded.has(category(x.budgetCategory)))),es=expenses.filter(x=>!x.archived&&(!pure||!excluded.has(category(x.cat))));const v=ledgerStats(ss,es,categories.filter(c=>!pure||!excluded.has(c)),trip.people);summary.textContent='예산 '+won(v.budget)+' / 실제 '+won(v.actual)+' / 차액 '+won(v.difference);const rows=v.rows.filter(r=>zero.checked||r.budget||r.actual);if(sort.value!=='category')rows.sort((a,b)=>b[sort.value]-a[sort.value]||a.name.localeCompare(b.name,'ko'));
 for(const r of rows){const a=add(chart,'article');const head=add(a,'div');head.className='ledger-heading';add(head,'strong',r.name).prepend(categoryIcon('ledger',r.name,{decorative:true}));const both=add(head,'button','세부내역');both.type='button';const delta=r.actual-r.budget,pct=r.actualPct-r.budgetPct;const sign=n=>n>0?'+':'';add(head,'small','비중 '+sign(pct)+pct.toFixed(1)+'%p / '+sign(delta)+won(delta));const blocks=[];
 for(const [k,label,color] of [['budget','예산','#267966'],['actual','실제','#d18b39']]){const items=(k==='budget'?orderedSchedules(ss.filter(s=>(category(s.budgetCategory)||'기타비용')===r.name)):sortedExpenses(es.filter(e=>(category(e.cat)||'기타비용')===r.name))).filter(x=>zero.checked||amount(x,k==='budget'?'budget':'amount')>0);const btn=add(a,'button');btn.type='button';btn.className='ledger-bar';btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label',label+' '+won(r[k])+' · '+items.length+'건');add(btn,'span',label+'('+items.length+')');const track=add(btn,'div');track.className='ledger-track';const bar=add(track,'div');bar.style.cssText='height:100%;border-radius:5px;background:'+color+';width:'+r[k+'Pct']+'%';add(btn,'span',r[k+'Pct'].toFixed(1)+'%');add(btn,'strong',won(r[k]));const d=add(a,'div');d.hidden=true;add(d,'strong',label+' 상세 내역');if(!items.length)add(d,'p','내역 없음');for(const x of items){const s=k==='budget'?x:byId.get(x.scheduleId);add(d,'p',[k==='budget'?[dateFor(trip.start,x.day),x.time].filter(Boolean).join(' '):expenseWhen(x,byId,trip.start).label,x.place,k==='budget'?x.expenseMemo:x.memo,won(amount(x,k==='budget'?'budget':'amount'))].filter(Boolean).join(' · '));}const set=open=>{d.hidden=!open;btn.setAttribute('aria-expanded',String(open));};btn.onclick=()=>set(d.hidden);blocks.push({d,set});}
 both.onclick=()=>{const open=blocks.some(x=>x.d.hidden);for(const x of blocks)x.set(open);};}
 }sort.onchange=render;zero.onchange=render;mode.onchange=render;render();
}

export function settlementAmounts(total,people){
 if(!Number.isSafeInteger(total)||total<0||!Number.isInteger(people)||people<1||people>1000)throw Error('정산 금액·인원 확인');
 const exact=Math.round(total/people),rounded=Math.ceil(total/people/100)*100;
 return {exact,rounded,roundedTotal:rounded*people,excess:rounded*people-total};
}
export function settlementReport(trip,schedules,expenses,categories,people,pure=false){
 const v=ledgerStats(schedules,expenses,categories,people),budget=pure?v.pureBudget:v.budget,actual=pure?v.pureActual:v.actual;if(budget===null||actual===null)throw Error('기존 혼합 분류를 확인하세요.');
 const a=settlementAmounts(actual,people),byId=new Map(schedules.map(s=>[s.id,s]));
 const selected=sortExpenses(expenses.filter(e=>!e.archived&&(!pure||!excluded.has(category(e.cat)))&&amount(e,'amount')>0),byId,trip.start);
 const rows=v.rows.filter(r=>r.actual>0&&(!pure||!excluded.has(r.name))).sort((a,b)=>b.actual-a.actual);
 const lines=['['+trip.name+'] 여행비용 균등 정산 참고',trip.start+' ~ '+trip.end+' · '+people+'명',pure?'순수 여행비용':'모든 비용','', '카테고리별 실제 지출',...rows.map(r=>r.name+': '+won(r.actual)+' ('+(actual?100*r.actual/actual:0).toFixed(1)+'%)'),'','지출 상세',...selected.map(e=>{const s=byId.get(e.scheduleId);return [expenseWhen(e,byId,trip.start).label,category(e.cat),e.place,won(e.amount)].filter(Boolean).join(' · ');}), '', '총 예산 '+won(budget),'실제 지출 '+won(actual),'1인당 균등 분담 '+won(a.exact),'100원 단위 올림 '+won(a.rounded),'올림 후 총액 '+won(a.roundedTotal)+' (초과 '+won(a.excess)+')','개별 선결제·개인 부담·환불은 별도 확인 필요'];
 return lines.join('\n');
}
export function renderSettlement(root,trip,schedules,expenses,categories){
 const d=add(root,'details');d.className='settlement-panel';add(d,'summary','1/N 회비 계산 · 정산 내용 복사');const grid=add(d,'div');grid.className='input-grid';const l=add(grid,'label','분담 인원');const count=add(l,'input');count.type='number';count.min='1';count.max='1000';count.step='1';count.value=String(trip.people);const l2=add(grid,'label','분담 비용');const mode=add(l2,'select');for(const [k,label] of [['all','모든 비용'],['pure','순수 여행비용']]){const o=add(mode,'option',label);o.value=k;}
 const out=add(d,'p');out.setAttribute('role','status');const b=add(d,'button','정산 내용 복사');b.type='button';const fallback=add(d,'textarea');fallback.hidden=true;fallback.readOnly=true;fallback.setAttribute('aria-label','정산 복사용 내용');fallback.rows=5;
 const calculate=()=>{const v=ledgerStats(schedules,expenses,categories,trip.people),total=mode.value==='pure'?v.pureActual:v.actual;if(total===null)throw Error('기존 혼합 분류 확인 필요');if(count.value==='')throw Error('분담 인원을 입력하세요.');return settlementAmounts(total,Number(count.value));};
 const render=()=>{fallback.hidden=true;fallback.value='';try{const a=calculate();out.textContent='1인당 '+won(a.exact)+' · 100원 올림 '+won(a.rounded)+' · 올림 후 초과 '+won(a.excess);b.disabled=false;}catch(e){out.textContent=e.message;b.disabled=true;}};count.oninput=render;mode.onchange=render;render();add(d,'small','균등 분담 참고값입니다. 선결제·개인 부담금·환불은 별도 확인합니다. 인원 변경은 이 계산에만 적용됩니다.');
 b.onclick=async()=>{try{calculate();if(!confirm('여행명과 지출 장소·금액이 포함된 정산 내용을 복사할까요?'))return;const value=settlementReport(trip,schedules,expenses,categories,Number(count.value),mode.value==='pure');try{await navigator.clipboard.writeText(value);out.textContent='정산 내용 복사 완료';}catch{fallback.value=value;fallback.hidden=false;fallback.focus();fallback.select();out.textContent='자동 복사 실패 · 아래 내용을 직접 복사하세요.';}}catch(e){out.textContent=e.message;}};
}
