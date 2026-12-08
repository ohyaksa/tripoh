const el=(tag,s)=>{const e=document.createElement(tag);if(s!==undefined)e.textContent=s;return e;};
const add=(p,tag,s)=>{const e=el(tag,s);p.append(e);return e;};
export function renderExtras({root,tripId,data,api,member,roster,reload,error,active}){
 const master=member.role==='master',identity=master?'master':member.memberId;
 const x=api.extras;
 const labelFor=id=>id==='master'?'마스터':roster.find(m=>m.memberId===id)?.name??(id===identity?member.name??'본인':id?'지정 회원':'미지정');
 const run=async fn=>{if(!active())return;try{await fn();if(active())await reload();}catch(e){if(active())error(e)}};
 const button=(p,label,fn)=>{const b=add(p,'button',label);b.type='button';b.onclick=async()=>{b.disabled=true;try{await run(fn)}finally{b.disabled=false;}};return b;};
 function form(p,title,fields,submit){const d=add(p,'details');add(d,'summary',title);const f=add(d,'form');for(const a of fields){const l=add(f,'label',a.label),c=add(l,a.options?'select':'input');c.name=a.name;c.required=!!a.required;if(a.options){for(const v of a.options){const o=add(c,'option',v.label);o.value=v.value;}}else{c.type=a.type??'text';if(a.max)c.maxLength=a.max;}c.value=String(a.value??'');}const b=add(f,'button','저장');b.type='submit';f.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{await run(()=>submit(Object.fromEntries(new FormData(f))))}finally{b.disabled=false;}};}
 const confirmRemove=(what,fn)=>()=>{if(confirm(what+' 삭제할까요?'))return fn();};
 add(root,'h3','여행 공지');const notices=[...data.notices].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
 if(!notices.length)add(root,'p','등록된 공지 없음');
 const noticeFields=n=>[{label:'제목',name:'title',value:n.title,max:30,required:true},{label:'내용',name:'body',value:n.body,max:300},{label:'날짜',name:'date',type:'date',value:n.date,required:true}];
 for(const [i,n] of notices.entries()){const a=add(root,i<3?'article':'details');if(i>=3)add(a,'summary',n.title);else add(a,'strong',n.title);add(a,'p',n.body);add(a,'small',n.date);if(master){form(a,'공지 수정',noticeFields(n),v=>x.saveNotice(tripId,v,n.id));button(a,'공지 삭제',confirmRemove('공지',()=>x.removeNotice(tripId,n.id)));}}
 if(master&&notices.length<5)form(root,'공지 추가',noticeFields({date:new Date().toISOString().slice(0,10)}),v=>x.saveNotice(tripId,v));
 function checks(title,rows,personal){
  add(root,'h3',title);add(root,'p',rows.filter(v=>v.done).length+' / '+rows.length+' 완료');
  const fields=v=>[{label:'준비물',name:'title',value:v.title,max:120,required:true},{label:'분류',name:'category',value:v.category,max:80},...(personal?[]:[{label:'담당자',name:'assignee',value:v.assignee,options:[{value:'',label:'미지정'},{value:'master',label:'마스터'},...roster.map(m=>({value:m.memberId,label:m.name}))]}])];
  for(const v of rows){const a=add(root,'article');add(a,'strong',v.title);add(a,'small',v.category+(personal?'':' · '+labelFor(v.assignee))+(v.done?' · 완료':' · 준비 중'));if(master||personal||v.assignee===identity)button(a,v.done?'완료 취소':'완료',()=>x.markCheck(tripId,v.id,!v.done,personal));if(master||personal){form(a,'수정',fields(v),d=>x.saveCheck(tripId,{...d,done:v.done},v.id,personal));button(a,'삭제',confirmRemove('준비물',()=>x.removeCheck(tripId,v.id,personal)));}}
  if(master||personal)form(root,'준비물 추가',fields({assignee:''}),v=>x.saveCheck(tripId,v,null,personal));
 }
 checks('공용 준비물',data.checks,false);checks('내 준비물',data.personal,true);
 add(root,'h3','차량 배정');const carFields=c=>[{label:'차량 이름',name:'name',value:c.name,max:80,required:true},{label:'총 인승',name:'capacity',type:'number',value:c.capacity,required:true},{label:'운전자 이름',name:'driver',value:c.driver,max:80},{label:'탑승자 이름(쉼표 구분)',name:'riders',value:c.riders?.join(', ')}];
 for(const c of data.cars){const a=add(root,'article');add(a,'strong',c.name+' · '+c.capacity+'인승');add(a,'p','운전자: '+(c.driver||'미지정'));add(a,'p','탑승자: '+(c.riders.join(', ')||'미지정'));if(master){form(a,'차량 수정',carFields(c),v=>x.saveCar(tripId,v,c.id));button(a,'차량 삭제',confirmRemove('차량',()=>x.removeCar(tripId,c.id)));}}
 if(master)form(root,'차량 추가',carFields({capacity:5,riders:[]}),v=>x.saveCar(tripId,v));
}
