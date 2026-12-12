import {mountExpenseFx,expenseDisplay,appendExpenseFxDetails} from './expense-fx-ui.mjs';
import {expenseTags,transferTags,mountLedgerTags} from './group-ledger-colors.mjs';
// Editor for an already activated accounting configuration. Never activates a trip.
const add=(p,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.append(e);return e;};
const button=(p,t,fn)=>{const b=add(p,'button',t);b.type='button';b.onclick=fn;return b;};
const field=(p,label,type,value='')=>{const l=add(p,'label',label),e=add(l,'input');e.type=type;e.value=value;e.setAttribute('aria-label',label);if(type==='number'){e.min='1';e.step='1';e.inputMode='numeric';}return e;};
const select=(p,label,choices,value='')=>{const l=add(p,'label',label),e=add(l,'select');e.setAttribute('aria-label',label);for(const [k,t] of choices){const o=add(e,'option',t);o.value=k;}if(choices.some(([k])=>k===value))e.value=value;return e;};
const dateToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const amount=e=>{if(!/^\d+$/.test(e.value)||!Number.isSafeInteger(Number(e.value))||Number(e.value)<=0||Number(e.value)>1e12)throw Error('원화 금액을 정확하게 입력하세요.');return Number(e.value);};
const won=n=>Number(n).toLocaleString('ko-KR')+'원';
const EXP={advance:'내가 대신 낸 공동비용',commonFund:'모아 둔 돈으로 함께 쓴 비용',personalFund:'모아 둔 돈으로 개인 물건 구입',exclude:'공동정산에 넣지 않음'};
const TRANS={contribution:'회비 받기',refund:'남은 회비 돌려주기',reimbursement:'대신 낸 돈 돌려주기',personalRepayment:'공금으로 쓴 개인비용 돌려받기',direct:'참가자끼리 실제 송금'};
export function mountGroupLedgerEditor(root,{api,trip,config,data,actor,master=false,readOnly=false,active=()=>true,work,mark,reload,rateDefaults,fxMode='auto'}){
 if(!config?.locked)return null;
 const manager=master||actor===config.treasurerId,participant=config.participantIds.includes(actor);
 if(!manager&&!participant)return null;
 const section=add(root,'div');section.className='group-ledger-editor';
 const msg=add(section,'p');msg.setAttribute('role','status');const actions=add(section,'div');actions.className='action-row';
 const form=add(section,'div');let editing=false;
 const names=[...config.participantIds,...(config.treasurerId&&!config.participantIds.includes(config.treasurerId)?[config.treasurerId]:[])].map(id=>[id,config.labels[id]??(id==='master'?'마스터':'정산 담당자')]);
 const name=id=>names.find(x=>x[0]===id)?.[1]??'미확인';
 const kinds=[['advance',EXP.advance],...(manager&&config.policy.fund?[['commonFund',EXP.commonFund]]:[]),...(manager&&config.policy.personalFund?[['personalFund',EXP.personalFund]]:[])];
 const expenseVoids=new Map((data.expenseVoids??[]).map(v=>[v.sourceId,v])),transferVoids=new Map((data.transferVoids??[]).map(v=>[v.sourceId,v]));
 const current=()=>active()&&section.isConnected;
 function close(){editing=false;mark('shared',false);form.replaceChildren();}
 function open(title,build,save){if(!current()||editing||readOnly)return;editing=true;mark('shared',true);msg.textContent='';form.replaceChildren();add(form,'h4',title);const fields=add(form,'div'),collect=build(fields),op=crypto.randomUUID();
  button(form,'기록 저장',()=>work('shared',section,msg,async()=>{const v=collect();await save(v,op);if(!current())return;close();msg.textContent='서버 저장 완료';try{await reload();}catch{if(current())msg.textContent='저장 완료 · 새로고침으로 확인하세요.';}}));
  button(form,'입력 취소',close);
 }
 function chooseExpense(p,previous=null,classification=false){
  const opts=classification?[...kinds,['exclude',EXP.exclude]]:kinds;
  const k=select(p,'어떤 돈인가요?',opts,previous?.kind??'advance'),details=add(p,'div'),preview=add(p,'div');preview.setAttribute('aria-live','polite');let values;
  function draw(){details.replaceChildren();const kind=k.value;let payer=null,beneficiary=null;
   if(kind==='advance'&&manager)payer=select(details,'누가 대신 냈나요?',names,previous?.payerId??(names.some(([id])=>id===actor)?actor:names[0]?.[0]));
   if(kind==='personalFund')beneficiary=select(details,'누구의 개인비용인가요?',names,previous?.beneficiaryId);
   values=()=>({kind,payerId:kind==='exclude'?'':kind==='advance'?(payer?.value??actor):config.treasurerId,beneficiaryId:beneficiary?.value??''});
   const show=()=>{preview.replaceChildren();const v=values();mountLedgerTags(preview,expenseTags(v.kind,{...v,name}));};if(payer)payer.onchange=show;if(beneficiary)beneficiary.onchange=show;show();
  }k.onchange=draw;draw();return ()=>values();
 }
 if(!readOnly){
  button(actions,'공동비용 입력',()=>open('함께 쓴 돈 입력',p=>{
   const meaning=chooseExpense(p),place=field(p,'어디에 썼나요?','text'),date=field(p,'결제 날짜','date',dateToday()),price=field(p,'결제 금액 (원)','number'),memo=field(p,'메모 (선택)','text');
   const k=p.querySelector('select');function privacy(){const personal=k.value==='personalFund';place.parentElement.hidden=personal;memo.parentElement.hidden=personal;if(personal){place.value='';memo.value='';}}k.addEventListener('change',privacy);privacy();
   const fxControl=mountExpenseFx(p,{trip,amountField:price,defaults:rateDefaults,mode:fxMode,active:current});
   return ()=>{const v=fxControl.prepare();return {data:{...meaning(),date:date.value,amount:v?.amount??amount(price),place:place.value,memo:memo.value,...(v?{fx:v.fx}:{})},rate:v,control:fxControl};};
  },async(v,op)=>{await api.addShared(trip.id,v.data,op);await v.control.afterSave(v.rate);}));
  if(manager)button(actions,config.policy.fund?'회비·입출금 기록':'실제 송금 기록',()=>open('실제로 주고받은 돈',p=>{
   const choices=config.policy.fund?['contribution','refund','reimbursement','personalRepayment']:['direct'];
   const k=select(p,'어떤 돈을 주고받았나요?',choices.map(x=>[x,TRANS[x]])),m=select(p,config.policy.fund?'대상 참가자':'보낸 사람',names),to=config.policy.fund?null:select(p,'받은 사람',names),date=field(p,'돈을 주고받은 날짜','date',dateToday()),price=field(p,'실제 금액 (원)','number');
   add(p,'small','이미 주고받은 돈만 기록합니다. TripOh가 송금하거나 자동으로 결제하지 않습니다.');
   return ()=>({kind:k.value,memberId:m.value,recipientId:to?.value??'',date:date.value,amount:amount(price)});
  },(v,op)=>api.addTransfer(trip.id,v,op)));
 }
 const legacy=add(section,'details');add(legacy,'summary','기존 지출 분류');const cMap=new Map((data.classifications??[]).map(c=>[c.sourceId,c]));
 for(const r of (data.legacyExpenses??[]).filter(x=>!x.archived)){
  const c=cMap.get(r.id),a=add(legacy,'article');add(a,'strong',(r.place??'기존 지출')+' · '+won(r.amount));mountLedgerTags(a,expenseTags(c?.kind,{...c,name}));add(a,'small',c?EXP[c.kind]:'아직 분류하지 않음');
  if(c?.history?.length)add(a,'small','이전 분류 '+c.history.length+'회 보존');
  if(manager&&!readOnly)button(a,c?'분류 정정':'이 지출 분류',()=>open(c?'기존 분류 정정':'기존 지출 분류',p=>{
   add(p,'p',r.place+' · '+won(r.amount)+' (원본은 그대로 유지)');const meaning=chooseExpense(p,c,true),reason=c?field(p,'정정 이유','text'):null;
   return ()=>({...meaning(),...(reason?{reason:reason.value}:{})});
  },v=>c?api.correctClassification(trip.id,r.id,v,{amount:r.amount,classification:c}):api.classifyLegacy(trip.id,r.id,v,r.amount)));
 }
 function original(r){const {id,...v}=r;return v;}
 function cancelFact(kind,r){open('잘못 입력한 기록 정정',p=>{add(p,'p',won(r.amount)+' · 원본은 보존하고 정산에서만 제외합니다.');add(p,'small','실제 반환·환불은 돈을 주고받은 기록으로 입력하세요.');const reason=field(p,'정정 이유','text');return ()=>reason.value;},reason=>api.voidRecordedFact(trip.id,kind,r.id,reason,original(r)));}
 const ledger=add(section,'details');add(ledger,'summary','공동비용 기록');
 for(const r of (data.expenses??[]).filter(x=>!x.archived)){
  const a=add(ledger,'article'),v=expenseVoids.get(r.id);mountLedgerTags(a,expenseTags(r.kind,{...r,name}));add(a,'strong',(EXP[r.kind]??'공동비용')+' · '+expenseDisplay(r));appendExpenseFxDetails(a,r);add(a,'small',name(r.payerId)+' · '+r.date+(r.place?' · '+r.place:'')+(r.kind==='personalFund'?' · '+name(r.beneficiaryId):''));
  add(a,'small',v?'오입력 제외 · '+v.reason:r.approval==='pending'?'확인 대기':r.approval==='rejected'?'반려':'확인 완료');
  if(manager&&!readOnly&&!v&&r.approval==='pending')for(const [state,label] of [['confirmed','대납 확인'],['rejected','반려']])button(a,label,()=>work('shared',section,msg,async()=>{if(editing||!current())return;if(!confirm(label+'할까요?'))return;await api.reviewAdvance(trip.id,r.id,state);if(current())await reload();}));
  if(manager&&!readOnly&&!v&&r.approval==='confirmed'){button(a,'오입력 정정',()=>cancelFact('expense',r));if(r.fx)button(a,'환율·청구금액 수정',()=>open('외화 결제 수정',p=>{const price=field(p,'결제 금액 (원)','number',r.amount),control=mountExpenseFx(p,{trip,existing:r,amountField:price,defaults:rateDefaults,mode:fxMode,active:current});return ()=>({v:control.prepare(),control});},async({v,control})=>{await api.reviseSharedFx(trip.id,r.id,v,original(r));await control.afterSave(v);}));}
 }
 const paid=add(section,'details');add(paid,'summary','실제 주고받은 돈 기록');
 for(const r of (data.transfers??[]).filter(x=>!x.archived)){
  const a=add(paid,'article'),v=transferVoids.get(r.id);mountLedgerTags(a,transferTags(r.kind,{...r,name}));add(a,'strong',(TRANS[r.kind]??'입출금')+' · '+won(r.amount));add(a,'small',name(r.memberId)+(r.recipientId?' → '+name(r.recipientId):'')+' · '+r.date);if(v)add(a,'small','오입력 제외 · '+v.reason);if(manager&&!readOnly&&!v)button(a,'오입력 정정',()=>cancelFact('transfer',r));
 }
 return section;
}
