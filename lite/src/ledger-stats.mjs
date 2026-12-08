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
export function renderLedger(root,schedules,expenses,categories,trip){
 const v=ledgerStats(schedules,expenses,categories,trip.people);
 add(root,'h3','여행비용 통계');add(root,'p','예산 '+won(v.budget)+' / 실제 '+won(v.actual)+' / 차액 '+won(v.difference));
 add(root,'p','순수 예산 '+won(v.pureBudget)+' / 순수 지출 '+won(v.pureActual));add(root,'p','1인당 순수 지출 평균 '+won(v.perPerson)+' (정산 금액 아님)');
 const sort=add(root,'select');sort.setAttribute('aria-label','통계 정렬');for(const [k,l] of [['category','분류 순서'],['actual','실제 지출 큰 순'],['budget','예산 큰 순']]){const o=add(sort,'option',l);o.value=k;}
 const label=add(root,'label'),zero=add(label,'input');zero.type='checkbox';label.append(document.createTextNode(' 0원 항목 포함'));add(root,'small','청록: 예산 / 주황: 실제 지출 · 막대를 누르면 해당 내역 표시');const chart=add(root,'div'),byId=new Map(schedules.map(s=>[s.id,s]));
 function render(){chart.replaceChildren();const rows=v.rows.filter(r=>zero.checked||r.budget||r.actual);if(sort.value!=='category')rows.sort((a,b)=>b[sort.value]-a[sort.value]||a.name.localeCompare(b.name,'ko'));const max=Math.max(1,...rows.flatMap(r=>[r.budget,r.actual]));
  for(const r of rows){const a=add(chart,'article');add(a,'strong',r.name+' · 차액 '+won(r.difference));const detail=document.createElement('div');detail.hidden=true;let opened='';
   for(const [k,label,color,count,pct,items] of [['budget','예산','#267966',r.budgetCount,r.budgetPct,r.plans],['actual','실제','#d18b39',r.actualCount,r.actualPct,r.paid]]){const btn=add(a,'button');btn.type='button';btn.style.cssText='display:block;width:100%;background:white;color:#18332b;text-align:left;padding:7px 8px';btn.setAttribute('aria-expanded','false');add(btn,'span',label+' '+won(r[k])+' · '+count+'건 · '+pct.toFixed(1)+'%');const track=add(btn,'div');track.style.cssText='height:9px;background:#e6ece8;border-radius:5px;margin-top:6px';const bar=add(track,'div');bar.style.cssText='height:100%;border-radius:5px;background:'+color+';width:'+100*r[k]/max+'%';
    btn.onclick=()=>{const close=opened===k&&!detail.hidden;for(const el of a.querySelectorAll('button'))el.setAttribute('aria-expanded','false');detail.replaceChildren();if(close){detail.hidden=true;opened='';return;}opened=k;detail.hidden=false;btn.setAttribute('aria-expanded','true');add(detail,'strong',label+' 상세 내역');if(!items.length)add(detail,'p','내역 없음');for(const x of items){const s=k==='budget'?x:byId.get(x.scheduleId);add(detail,'p',[s?dateFor(trip.start,s.day):x.stage,x.place,won(amount(x,k==='budget'?'budget':'amount'))].filter(Boolean).join(' · '));}};}
   a.append(detail);
  }
 }
 sort.onchange=render;zero.onchange=render;render();
}
