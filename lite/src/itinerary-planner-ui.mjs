import {planItinerary,toMinute,clockText} from './itinerary-planner.mjs';
import {segmentEstimate} from './route-weather.mjs';
const add=(p,t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=s;p.append(e);return e;};
const btn=(p,s,fn)=>{const b=add(p,'button',s);b.type='button';b.onclick=fn;return b;};
const input=(p,name,type,value)=>{const l=add(p,'label',name),e=add(l,'input');e.type=type;e.value=value??'';e.setAttribute('aria-label',name);return e;};
const mins=(s)=>s===''?null:Number(s);
const recommend=r=>/공항|airport/i.test(r.place)?120:/전망대|observatory/i.test(r.place)?20:({관광:90,식당:60,카페:40,쇼핑:60,장보기:30,휴게소:20}[r.category]??null);
const locked=r=>r.done===true||r.fixed===true;
const pair=(a,b)=>JSON.stringify([a,b]);
export function mountItineraryPreview(root,{schedules,initialDay,dayCount,onClose,active=()=>root.isConnected}){
 const f=add(root,'form');f.className='itinerary-preview';f.onsubmit=e=>e.preventDefault();
 const top=add(f,'div');top.className='editor-actions';btn(top,'닫기',onClose);
 add(f,'p','변경 전후를 비교하는 개발용 미리보기입니다. 실제 일정은 저장하지 않습니다. 고정·체류시간 설정도 이 화면에서만 유지됩니다.');
 const l=add(f,'label','조정할 일차'),day=add(l,'select');day.setAttribute('aria-label','조정할 일차');
 for(let n=1;n<=dayCount;n++){const o=add(day,'option',n+'일차');o.value=String(n);}
 day.value=String(initialDay>=1&&initialDay<=dayCount?initialDay:1);
 const modes=add(f,'div');modes.className='action-row planner-modes';
 const controls=add(f,'div'),list=add(f,'div'),pairs=add(f,'div'),result=add(f,'div');result.setAttribute('role','status');
 let rows=[],order=[],base=[],mode='slots',chosen=new Set(),overrides=new Map(),offset=30,start=null,dragId=null;const modeButtons=new Map();
 for(const [k,label] of [['slots','기존 시간 유지'],['duration','자동 시간 계산'],['shift','시간 일괄 조정']])modeButtons.set(k,btn(modes,label,()=>{mode=k;if(k==='shift')order=base.slice();draw();}));
 function resetDay(){rows=schedules.filter(r=>r.day===Number(day.value)&&r.archived!==true).map(r=>({...r,duration:null,fixed:false,buffer:0}));base=rows.filter(r=>toMinute(r.time)!==null).sort((a,b)=>toMinute(a.time)-toMinute(b.time)||a.id.localeCompare(b.id)).map(r=>r.id);order=base.slice();chosen=new Set();overrides=new Map();start=null;offset=30;dragId=null;draw();}
 const row=id=>rows.find(r=>r.id===id);
 function canMove(i,j){if(mode==='shift'||i<0||j<0||i>=order.length||j>=order.length)return false;return order.slice(Math.min(i,j),Math.max(i,j)+1).every(id=>!locked(row(id)));}
 function move(i,j){if(i===j||!canMove(i,j))return;const [id]=order.splice(i,1);order.splice(j,0,id);draw();}
 function leg(a,b){const key=pair(a.id,b.id);if(overrides.has(key)){const v=overrides.get(key);return v==null?null:{from:a.id,to:b.id,minutes:v,source:'user'};}if(base.indexOf(b.id)===base.indexOf(a.id)+1&&Number.isInteger(a.manualMins)&&a.manualMins>=0)return {from:a.id,to:b.id,minutes:a.manualMins,source:'existing-pair'};const v=segmentEstimate({...a,manualKm:null,manualMins:null},b);return Number.isInteger(v?.mins)?{from:a.id,to:b.id,minutes:v.mins,source:'coordinate-estimate'}:null;}
 function compute(){if(!active())return;result.replaceChildren();add(result,'h4','변경 전후 비교');if(!rows.length){add(result,'p','등록된 일정이 없습니다.');return;}try{const legs=order.slice(0,-1).map((id,i)=>leg(row(id),row(order[i+1]))).filter(Boolean),p=planItinerary({rows,order,mode,offset,selected:[...chosen],start,legs});for(const r of p.rows){const a=add(result,'div');a.className='planner-result-row';add(a,'strong',row(r.id).place);add(a,'span',r.oldTime+' → '+(r.time??'미확인')+(r.protected?' · 고정/완료':''));}for(const id of p.excluded)add(result,'small',row(id).place+' · 시간 미정: 변경 제외');for(const e of p.problems)add(result,'p',(e.id?row(e.id)?.place+' · ':'')+e.detail);for(const e of p.warnings)add(result,'small',row(e.id)?.place+' · '+e.detail);add(result,'strong',p.ok?'계산 검증 통과 · 실제 저장되지 않음':'확인할 항목이 있습니다 · 실제 저장되지 않음');}catch(e){add(result,'p',e.message);}}
 function draw(){if(!active())return;for(const [k,b] of modeButtons)b.setAttribute('aria-pressed',String(k===mode));controls.replaceChildren();list.replaceChildren();pairs.replaceChildren();if(mode==='duration'){const a=input(controls,'첫 일정 시작 시간','time',start===null?row(base[0])?.time:clockText(start));a.oninput=()=>{start=toMinute(a.value);compute();};}if(mode==='shift'){const a=input(controls,'변경할 시간 (분)','number',offset);a.min='-1439';a.max='1439';a.oninput=()=>{offset=a.value===''?NaN:Number(a.value);compute();};const group=add(controls,'div');group.className='action-row';for(const n of [-30,15,30,60])btn(group,(n>0?'+':'')+n+'분',()=>{offset=n;draw();});btn(group,'변경 가능 일정 모두 선택',()=>{chosen=new Set(order.filter(id=>!locked(row(id))));draw();});}
 const rec=btn(controls,'체류시간 추천값 채우기',()=>{for(const r of rows)if(r.duration===null&&!r.done)r.duration=recommend(r);draw();});rec.disabled=!order.length;
 for(const [i,id] of order.entries()){const r=row(id),a=add(list,'article');a.dataset.plannerId=id;const head=add(a,'div');head.className='planner-row';add(head,'strong',r.time+' · '+r.place);if(mode!=='shift'){const up=btn(head,'↑',()=>move(i,i-1)),down=btn(head,'↓',()=>move(i,i+1));up.setAttribute('aria-label',r.place+' 위로');down.setAttribute('aria-label',r.place+' 아래로');up.disabled=!canMove(i,i-1);down.disabled=!canMove(i,i+1);a.draggable=!locked(r);a.ondragstart=e=>{dragId=id;e.dataTransfer?.setData('text/plain',id);};a.ondragover=e=>{if(dragId&&canMove(order.indexOf(dragId),i))e.preventDefault();};a.ondrop=e=>{e.preventDefault();if(dragId)move(order.indexOf(dragId),i);dragId=null;};a.ondragend=()=>{dragId=null;};}
 const info=add(a,'div');info.className='planner-inputs';const d=input(info,r.place+' 체류 (분)','number',r.duration);d.min='0';d.max='1440';d.oninput=()=>{r.duration=mins(d.value);compute();};const b=input(info,r.place+' 여유 (분)','number',r.buffer);b.min='0';b.max='1440';b.oninput=()=>{r.buffer=mins(b.value);compute();};
 if(r.done)add(a,'small','방문 완료 · 변경 제외');else{const lock=input(a,r.place+' 시간 고정','checkbox','');lock.checked=r.fixed;lock.onchange=()=>{r.fixed=lock.checked;if(r.fixed)chosen.delete(id);order=base.slice();draw();};}
 if(mode==='shift'&&!locked(r)){const check=input(a,r.place+' 시간 변경 대상','checkbox','');check.checked=chosen.has(id);check.onchange=()=>{check.checked?chosen.add(id):chosen.delete(id);compute();};}}
 if(order.length>1){const g=add(pairs,'details');g.open=true;add(g,'summary','장소 사이 이동시간');for(let i=0;i<order.length-1;i++){const a=row(order[i]),b=row(order[i+1]),key=pair(a.id,b.id),v=leg(a,b),line=add(g,'div'),d=input(line,a.place+' → '+b.place+' (분)','number',v?.minutes);d.min='0';d.max='1440';const s=add(line,'small',v?.source==='coordinate-estimate'?'좌표 기반 추정 · 실제 도로 소요시간 아님':v?.source==='existing-pair'?'기존 동일 구간 입력값':v?'직접 입력':'이동시간 미확인');d.oninput=()=>{overrides.set(key,mins(d.value));s.textContent=d.value?'직접 입력':'이동시간 미확인';compute();};}const bar=add(g,'div');bar.className='action-row';btn(bar,'미확인 구간 20분으로 가정',()=>{for(let i=0;i<order.length-1;i++){const a=row(order[i]),b=row(order[i+1]);if(!leg(a,b))overrides.set(pair(a.id,b.id),20);}draw();});}
 btn(controls,'순서·설정 초기화',resetDay);compute();}
 day.onchange=resetDay;resetDay();return f;
}
