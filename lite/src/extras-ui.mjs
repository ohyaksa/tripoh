import {mountWonInput,readWon,setWon,normalizeWonFields} from './money-input.mjs';
import {compactAction} from './ui-icons.mjs';
import {calendarDate} from './travel-home.mjs';
import {CHECK_GROUPS,uncheckedText} from './trip-extras.mjs';
const el=(tag,s)=>{const e=document.createElement(tag);if(s!==undefined)e.textContent=s;return e;};
const add=(p,tag,s)=>{const e=el(tag,s);p.append(e);return e;};
export function renderExtras({root,sections,tripId,data,api,member,roster,reload,error,active,readOnly=false}){
 const master=member.role==='master',identity=master?'master':member.memberId;
 const x=api.extras;const noticesRoot=sections?.notices??root,checksRoot=sections?.checks??root,carsRoot=sections?.cars??root;
 const labelFor=id=>id==='master'?'마스터':roster.find(m=>m.memberId===id)?.name??(id===identity?member.name??'본인':id?'지정 회원':'미지정');
 const run=async fn=>{if(readOnly||!active())return;try{await fn();if(active())await reload();}catch(e){if(active())error(e)}};
 const button=(p,label,fn)=>{const b=add(p,'button',label);b.type='button';compactAction(b,label);b.onclick=async()=>{b.disabled=true;try{await run(fn)}finally{b.disabled=false;}};return b;};
 function form(p,title,fields,submit){const d=add(p,'details');add(d,'summary',title);const f=add(d,'form');for(const a of fields){const l=add(f,'label',a.label),c=add(l,a.options?'select':'input');c.name=a.name;c.required=!!a.required;if(a.options){for(const v of a.options){const o=add(c,'option',v.label);o.value=v.value;}}else{c.type=a.type??'text';if(a.max)c.maxLength=a.max;}c.value=String(a.value??'');if(a.type==='number'&&['price','amount'].includes(a.name))mountWonInput(c);}const actions=add(f,'div');actions.className='editor-actions inline-editor-actions';f.prepend(actions);const b=add(actions,'button','저장');b.type='submit';compactAction(b,'저장');const cancel=add(actions,'button','취소');cancel.type='button';compactAction(cancel,'취소');cancel.onclick=()=>{if(!b.disabled){f.reset();d.open=false;}};f.onsubmit=async e=>{e.preventDefault();b.disabled=true;cancel.disabled=true;try{await run(()=>submit(normalizeWonFields(f,Object.fromEntries(new FormData(f)))))}finally{b.disabled=false;cancel.disabled=false;}};}
 const confirmRemove=(what,fn)=>()=>{if(confirm(what+' 삭제할까요?'))return fn();};
 add(noticesRoot,'h3','여행 공지');const notices=[...data.notices].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
 if(!notices.length)add(noticesRoot,'p','등록된 공지 없음');
 const noticeFields=n=>[{label:'제목',name:'title',value:n.title,max:30,required:true},{label:'내용',name:'body',value:n.body,max:300},{label:'날짜',name:'date',type:'date',value:n.date,required:true}];
 for(const [i,n] of notices.entries()){const a=add(noticesRoot,i<3?'article':'details');if(i>=3)add(a,'summary',n.title);else add(a,'strong',n.title);add(a,'p',n.body);add(a,'small',n.date);if(!readOnly&&master){form(a,'공지 수정',noticeFields(n),v=>x.saveNotice(tripId,v,n.id));button(a,'공지 삭제',confirmRemove('공지',()=>x.removeNotice(tripId,n.id)));}}
 if(!readOnly&&master&&notices.length<5)form(noticesRoot,'공지 추가',noticeFields({date:new Date().toISOString().slice(0,10)}),v=>x.saveNotice(tripId,v));
 function checks(title,rows,personal){
  const header=add(checksRoot,'div');header.className='panel-heading';add(header,'h3',title);add(header,'small',rows.filter(v=>v.done).length+' / '+rows.length+' 완료');
  const bar=add(checksRoot,'div');bar.className='action-row';let filter=null;const groups=[];const visible=v=>!filter||filter.value==='all'||v.assignee===filter.value;if(!personal){filter=add(bar,'select');filter.setAttribute('aria-label','공용 준비물 담당자 필터');for(const [id,label] of [['all','전체 담당자'],['','미지정'],...Array.from(new Set(rows.map(v=>v.assignee).filter(Boolean))).map(id=>[id,labelFor(id)])]){const o=add(filter,'option',label);o.value=id;}filter.onchange=()=>{for(const g of groups){for(const a of g.cards)a.node.hidden=!visible(a.row);const count=g.cards.filter(a=>visible(a.row)).length;g.section.hidden=count===0;g.title.textContent=g.label+' · '+g.cards.filter(a=>visible(a.row)&&a.row.done).length+'/'+count;}};}if(!readOnly&&master&&!personal)button(bar,'기본템플릿',async()=>{if(confirm('원본 기본 준비물 6개 중 없는 항목만 추가할까요? 구입 금액은 직접 확인해야 합니다.'))await x.addDefaultChecks(tripId);});
  const copy=add(bar,'button','미완료 복사');copy.type='button';const output=add(checksRoot,'textarea');output.hidden=true;output.readOnly=true;output.setAttribute('aria-label',title+' 복사용 내용');copy.onclick=async()=>{const value=uncheckedText(rows.filter(visible),labelFor);if(!value){copy.textContent='모두 완료';return;}const report='[미완료 '+title+']\n'+value;if(!confirm('준비물과 담당자 이름이 포함된 내용을 복사할까요?'))return;try{await navigator.clipboard.writeText(report);copy.textContent='복사 완료';output.hidden=true;}catch{output.value=report;output.hidden=false;output.focus();output.select();}};
  const groupOptions=[{value:'',label:'미분류'},...CHECK_GROUPS.map(([value,label])=>({value,label}))];
  const fields=v=>[{label:'항목',name:'title',value:v.title,max:120,required:true},{label:'대분류',name:'major',value:v.major??'',options:groupOptions},{label:'세부 분류·구입 장소',name:'category',value:v.category,max:80},{label:'예상 금액(원)',name:'price',value:v.price??0,type:'number',required:true},{label:'메모',name:'memo',value:v.memo,max:300},...(personal?[]:[{label:'담당자',name:'assignee',value:v.assignee,options:[{value:'',label:'미지정'},...(member.masterParticipates===true||v.assignee==='master'?[{value:'master',label:member.masterParticipates?'마스터':'마스터 (기존 배정)'}]:[]),...roster.map(m=>({value:m.memberId,label:m.name})),...(v.assignee&&v.assignee!=='master'&&!roster.some(m=>m.memberId===v.assignee)?[{value:v.assignee,label:'기존 지정 회원'}]:[])]}])];
  if(!readOnly&&(master||personal))form(checksRoot,'준비물 추가',fields({assignee:''}),v=>x.saveCheck(tripId,v,null,personal));
  for(const [major,label] of [...CHECK_GROUPS,['','기존 미분류']]){const items=rows.filter(v=>(CHECK_GROUPS.some(g=>g[0]===v.major)?v.major:'')===major);if(!items.length)continue;const section=add(checksRoot,'details');section.open=items.some(v=>!v.done);const heading=add(section,'summary',label+' · '+items.filter(v=>v.done).length+'/'+items.length);const group={section,title:heading,label,cards:[]};groups.push(group);
   for(const v of items){const a=add(section,'article');a.className='check-card';group.cards.push({node:a,row:v});add(a,'strong',v.title);add(a,'small',[v.category,personal?'':labelFor(v.assignee),v.price?Number(v.price).toLocaleString('ko-KR')+'원':'',v.done?'완료':'준비 중'].filter(Boolean).join(' · '));if(v.memo)add(a,'small',v.memo);
    if(!readOnly&&(master||personal||v.assignee===identity))button(a,v.done?'완료 취소':'완료',()=>x.markCheck(tripId,v.id,!v.done,personal));
    if(!personal&&v.ledgerExpenseId)add(a,'small','가계부 반영 완료 · 지출 수정은 가계부에서');else if(!readOnly&&master&&!personal&&v.major==='buy'){form(a,'가계부반영',[{label:'실제 구입 장소',name:'place',value:v.category,max:160,required:true},{label:'실제 지출 금액(원)',name:'amount',type:'number',value:'',required:true},{label:'실제 지출일',name:'spentDate',type:'date',value:calendarDate()},{label:'실제 지출시간 (선택)',name:'spentTime',type:'time',value:''}],async input=>{if(!confirm('실제 구입 금액을 장보기 지출로 한 번 등록할까요? 예상 예산은 변경하지 않습니다.'))return;await x.postPurchase(tripId,v.id,input);});}
    if(!readOnly&&(master||personal)){const manage=add(a,'details');add(manage,'summary','항목 관리');form(manage,'수정',fields(v),d=>x.saveCheck(tripId,{...d,done:v.done},v.id,personal));if(!v.ledgerExpenseId)button(manage,'삭제',confirmRemove('준비물',()=>x.removeCheck(tripId,v.id,personal)));}}
  }
 }
 checks('공용 준비물',data.checks,false);if(!master||member.masterParticipates===true)checks('내 준비물',data.personal,true);else if(data.personal.length)add(checksRoot,'small','마스터의 기존 개인 준비물 기록은 보존됩니다. 현재 미참여 상태입니다.');
 add(carsRoot,'h3','차량 배정');
 const carForm=(p,c={capacity:5,riders:[]})=>{
  const d=add(p,'details');add(d,'summary',c.id?'차량 수정':'차량 추가');const f=add(d,'form');
  const input=(label,name,type,value)=>{const l=add(f,'label',label),i=add(l,'input');i.name=name;i.type=type;i.value=String(value??'');i.required=true;return i;};
  const name=input('차량 이름','name','text',c.name);name.maxLength=80;const cap=input('총 인승','capacity','number',c.capacity);cap.min='1';cap.max='20';cap.step='1';
  const available=[...(member.masterParticipates===true?[{memberId:'master',name:'마스터'}]:[]),...roster.filter(m=>m.active!==false)];
  const driver=add(add(f,'label','운전자'),'select');const blank=add(driver,'option','미지정');blank.value='';
  for(const m of available){const o=add(driver,'option',m.name+' · '+m.memberId.slice(0,6));o.value=m.memberId;}
  if(c.driverId&& !available.some(m=>m.memberId===c.driverId)){const o=add(driver,'option','기존 배정 회원 (현재 선택 불가)');o.value=c.driverId;}
  driver.value=c.driverId??'';
  const riders=add(f,'div');add(riders,'strong','탑승 회원 선택');const boxes=[];
  for(const m of available){const l=add(riders,'label'),b=add(l,'input');b.type='checkbox';b.value=m.memberId;b.checked=(c.riderIds??[]).includes(m.memberId);b.style.width='auto';l.append(document.createTextNode(' '+m.name+' · '+m.memberId.slice(0,6)));boxes.push(b);}
  const missing=(c.riderIds??[]).filter(id=>!available.some(m=>m.memberId===id));
  const legacy=c.id&&!Array.isArray(c.riderIds);
  if(legacy)add(f,'small','기존 이름 배정: '+[c.driver,...(c.riders??[])].filter(Boolean).join(', ')+' · 이름 자동 매칭 없이 직접 회원을 선택하세요.');
  if(missing.length)add(f,'small','현재 선택할 수 없는 기존 탑승 회원 '+missing.length+'명은 저장 시 제외됩니다.');
  const save=add(f,'button','배정 저장');save.type='submit';f.onsubmit=async e=>{e.preventDefault();if((legacy||missing.length)&&!confirm('기존 이름/선택 불가 회원 배정을 새 선택으로 대체할까요?'))return;save.disabled=true;try{await run(()=>x.saveCar(tripId,{name:name.value,capacity:cap.value,driverId:driver.value,riderIds:boxes.filter(b=>b.checked).map(b=>b.value)},c.id??null));}finally{save.disabled=false;}};
 };
 for(const c of data.cars){const a=add(carsRoot,'article');add(a,'strong',c.name+' · '+c.capacity+'인승');add(a,'p','운전자: '+(c.driver||'미지정'));add(a,'p','탑승자: '+(c.riders.join(', ')||'미지정'));if(!Array.isArray(c.riderIds))add(a,'small','기존 이름 기반 기록');if(!readOnly&&master){carForm(a,c);button(a,'차량 삭제',confirmRemove('차량',()=>x.removeCar(tripId,c.id)));}}
 if(!readOnly&&master)carForm(carsRoot);
}
