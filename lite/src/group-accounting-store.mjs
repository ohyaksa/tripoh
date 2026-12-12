import {finalizationSnapshot} from './group-finalization.mjs';
import {createPrivateArchive} from './private-ledger-archive.mjs';
import {fxMatchesAmount,reviseFx} from './expense-fx.mjs';
import {projectGroupLedger} from './group-ledger-source.mjs';
import {accountingPolicy} from './group-accounting-policy.mjs';
import {memberGroups} from './core.mjs';
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
const fail=m=>{throw Error(m);};
const money=v=>{if(!Number.isSafeInteger(v)||v<0||v>1e12)fail('금액 확인');return v;};
const text=(v,max)=>{const s=String(v??'').trim();if(s.length>max)fail('입력 길이 확인');return s;};
export function configData(input,{trip,roster,masterParticipates=false,masterName='마스터'}){
 const policy=accountingPolicy(input.policy),ids=input.participantIds,treasurerId=input.treasurerId??'';
 if(!policy.shared||!Array.isArray(ids)||ids.length<1||ids.length>1000||ids.length!==trip.people||ids.some(x=>!id(x))||new Set(ids).size!==ids.length)fail('실제 참가자와 여행 인원을 확인하세요.');
 const map=new Map();
 for(const m of roster.filter(m=>m.active===true&&memberGroups(m).includes(trip.groupId))){if(!id(m.memberId)||map.has(m.memberId)||m.memberId==='master')fail('회원 식별 정보 확인');map.set(m.memberId,text(m.name,80));}
 if(masterParticipates)map.set('master',text(masterName,80)||'마스터');
 if(ids.some(x=>!map.get(x)))fail('이 여행의 활성 회원만 선택하세요. 초대 참가자 지원은 준비 중입니다.');
 if(policy.fund&&(!id(treasurerId)||(treasurerId!=='master'&&!ids.includes(treasurerId))))fail('총무를 지정하세요.');
 if(!policy.fund&&treasurerId!==''&&treasurerId!=='master'&&!ids.includes(treasurerId))fail('정산 담당자 확인');
 return {schema:1,policy,participantIds:ids.slice().sort(),labels:Object.fromEntries(ids.slice().sort().map(k=>[k,map.get(k)])),treasurerId,locked:false};
}
export function privateExpenseData(input){
 const date=String(input.date??'');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)fail('날짜 확인');
 const place=text(input.place,160);if(!place)fail('사용처를 입력하세요.');
 const amount=money(input.amount),fx=input.fx===undefined?null:fxMatchesAmount(input.fx,amount);return {date,place,amount,memo:text(input.memo,1000),archived:input.archived===true,...(fx?{fx}:{})};
}
// Separate paths by read authority. No private data flows to group ledger or exports.
export function createGroupAccountingStore({db,f,session,randomId}){
 const doc=(...p)=>db.doc(f,...p),col=(...p)=>db.collection(f,...p);
 const tripRef=t=>{if(!id(t))fail('여행 확인');return doc('trips',t);};
 const conf=t=>doc('trips',t,'accounting','settings'),closeRef=t=>doc('trips',t,'accounting','closure'),historyRef=(t,k)=>doc('trips',t,'accountingClosureHistory',k);
 async function own(t){tripRef(t);const u=await session();if(!['master','member'].includes(u.role))fail('로그인 확인');const m=u.role==='master'?'master':u.memberId;if(!id(m))fail('회원 확인');return m;}
 const sortDeep=v=>Array.isArray(v)?v.map(sortDeep):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sortDeep(v[k])])):v;
 async function append(t,collection,input,normalize,operationId=null){const actor=await own(t),recordId=operationId??randomId();if(!id(recordId))fail('기록 확인');const r=doc('trips',t,collection,recordId);
  await db.runTransaction(f,async tx=>{const [c,e]=await Promise.all([tx.get(conf(t)),tx.get(r)]);if(!c.exists())fail('여행비 설정 확인');const config=c.data();const manager=actor==='master'||actor===config.treasurerId;const data=normalize(input,{config,actor,manager});if(e.exists()){const old=e.data();const comparable=collection==='accountingExpenses'?{...old,approval:data.approval}:old;if(JSON.stringify(sortDeep(comparable))!==JSON.stringify(sortDeep(data)))fail('이미 사용한 기록 번호입니다. 저장 상태를 확인하세요.');return;}tx.set(r,data);});return recordId;}
 const privateArchive=createPrivateArchive({db,f,session,normalize:privateExpenseData});
 return {
  privateArchive,
  async listClosureHistory(t){await own(t);const rows=await db.getDocsFromServer(col('trips',t,'accountingClosureHistory'));return rows.docs.map(r=>({...r.data(),id:r.id}));},
  async reopenFinalization(t,token,reason,confirmation){if(confirmation!=='REOPEN_GROUP_SETTLEMENT'||await own(t)!=='master'||!id(token))fail('MASTER 정산 재개방 확인 필요');reason=text(reason,160);if(!reason)fail('정정 사유를 입력하세요.');await db.runTransaction(f,async tx=>{const [tr,r,h]=await Promise.all([tx.get(tripRef(t)),tx.get(closeRef(t)),tx.get(historyRef(t,token))]);if(!tr.exists()||tr.data().archived===true||!r.exists()||r.data().state!=='closed'||r.data().token!==token||h.exists())fail('확정 기록 또는 여행 상태를 다시 확인하세요.');tx.set(historyRef(t,token),{closure:r.data(),reason,reopenedBy:'master',reopenedAt:db.serverTimestamp()});tx.delete(closeRef(t));if(tr.data().status==='여행완료')tx.update(tripRef(t),{status:'완료 대기중'});});},
  async loadClosure(t){await own(t);const r=await db.getDocFromServer(closeRef(t));return r.exists()?r.data():null;},
  async beginFinalization(t){const actor=await own(t),token=randomId();if(!id(token))fail('정산 작업 번호 확인');await db.runTransaction(f,async tx=>{const [c,r,h]=await Promise.all([tx.get(conf(t)),tx.get(closeRef(t)),tx.get(historyRef(t,token))]);if(!c.exists()||!c.data().locked||!(actor==='master'||actor===c.data().treasurerId)||r.exists()||h.exists())fail('이미 정산을 확인하고 있거나 정산 권한이 없습니다.');tx.set(closeRef(t),{state:'checking',token,recordedBy:actor,startedAt:db.serverTimestamp()});});return token;},
  async cancelFinalization(t,token){const actor=await own(t);await db.runTransaction(f,async tx=>{const r=await tx.get(closeRef(t));if(!r.exists()||r.data().state!=='checking'||r.data().token!==token||!(actor==='master'||actor===r.data().recordedBy))fail('정산 확인 작업을 다시 확인하세요.');tx.delete(closeRef(t));});},
  async confirmFinalization(t,token,confirmation){if(confirmation!=='CONFIRM_GROUP_SETTLEMENT')fail('최종 정산 명시 확인 필요');const actor=await own(t),marker=await this.loadClosure(t);if(!marker||marker.state!=='checking'||marker.token!==token||marker.recordedBy!==actor)fail('정산 확인 작업을 다시 확인하세요.');const config=await this.loadConfig(t),data=await this.listShared(t),snapshot=await finalizationSnapshot(config,data);if(await own(t)!==actor)fail('계정 변경');await db.runTransaction(f,async tx=>{const [c,r]=await Promise.all([tx.get(conf(t)),tx.get(closeRef(t))]);if(!c.exists()||JSON.stringify(sortDeep(c.data()))!==JSON.stringify(sortDeep(config))||!r.exists()||r.data().state!=='checking'||r.data().token!==token||r.data().recordedBy!==actor)fail('정산 확인 상태가 변경되었습니다.');tx.update(closeRef(t),{state:'closed',snapshot,closedAt:db.serverTimestamp()});});return snapshot;},
  async loadConfig(t){await session();tripRef(t);const s=await db.getDocFromServer(conf(t));return s.exists()?s.data():null;},
  async saveDraft(t,input){const u=await session();if(u.role!=='master')fail('여행 관리자만 설정할 수 있습니다.');const tr=await db.getDocFromServer(tripRef(t));if(!tr.exists())fail('여행 확인');const trip=tr.data();const [g,rs]=await Promise.all([db.getDocFromServer(doc('groups',trip.groupId)),db.getDocsFromServer(col('members'))]);const next=configData(input,{trip,roster:rs.docs.map(x=>x.data()),masterParticipates:g.data()?.masterParticipates===true,masterName:u.accountingName??u.name??'마스터'});
   await db.runTransaction(f,async tx=>{const [a,b]=await Promise.all([tx.get(tripRef(t)),tx.get(conf(t))]);if(!a.exists()||a.data().groupId!==trip.groupId||a.data().people!==trip.people||a.data().archived===true||a.data().status==='여행완료')fail('여행 정보가 변경되었습니다.');if(b.exists()&&b.data().locked)fail('이미 시작한 정산 설정은 변경할 수 없습니다.');tx.set(conf(t),next);});return next;},
  async clearDraft(t){const u=await session();if(u.role!=='master')fail('여행 관리자만 설정할 수 있습니다.');tripRef(t);await db.runTransaction(f,async tx=>{const r=conf(t),c=await tx.get(r);if(!c.exists())return;if(c.data().locked)fail('이미 시작한 정산 설정은 지울 수 없습니다.');tx.delete(r);});},
  async activate(t,input){
   const u=await session();if(u.role!=='master')fail('여행 관리자만 시작할 수 있습니다.');
   const tr=await db.getDocFromServer(tripRef(t));if(!tr.exists())fail('여행 확인');const trip=tr.data();
   const [g,rs]=await Promise.all([db.getDocFromServer(doc('groups',trip.groupId)),db.getDocsFromServer(col('members'))]);
   const next=configData(input,{trip,roster:rs.docs.map(x=>x.data()),masterParticipates:g.data()?.masterParticipates===true,masterName:u.accountingName??u.name??'마스터'});
   await db.runTransaction(f,async tx=>{const [a,b]=await Promise.all([tx.get(tripRef(t)),tx.get(conf(t))]);if(!a.exists()||a.data().archived===true||a.data().status==='여행완료'||a.data().people!==trip.people||a.data().groupId!==trip.groupId||!b.exists()||b.data().locked||JSON.stringify(sortDeep(b.data()))!==JSON.stringify(sortDeep(next)))fail('저장된 여행비 설정을 다시 확인하세요.');tx.update(conf(t),{locked:true});});return {...next,locked:true};
  },
  async listShared(t){await own(t);const rows=await Promise.all(['accountingExpenses','accountingTransfers','expenses','accountingClassifications','accountingExpenseVoids','accountingTransferVoids'].map(k=>db.getDocsFromServer(col('trips',t,k))));const values=rows.map(s=>s.docs.map(x=>({...x.data(),id:x.id})));return {expenses:values[0],transfers:values[1],legacyExpenses:values[2],classifications:values[3].map(({id:recordId,...c})=>{if(recordId!==c.sourceId)fail('원본 지출 연결 확인');return c;}),expenseVoids:values[4],transferVoids:values[5]};},
  async classifyLegacy(t,sourceId,input,expectedAmount){const actor=await own(t);if(!id(sourceId)||!Number.isSafeInteger(expectedAmount))fail('원본 지출을 확인하세요.');const source=doc('trips',t,'expenses',sourceId),record=doc('trips',t,'accountingClassifications',sourceId);
   await db.runTransaction(f,async tx=>{const [c,e,r]=await Promise.all([tx.get(conf(t)),tx.get(source),tx.get(record)]);if(!c.exists()||!c.data().locked||!e.exists()||e.data().archived===true||e.data().amount!==expectedAmount||r.exists())fail('이미 분류했거나 원본 지출이 변경되었습니다. 다시 확인하세요.');
    const cfg=c.data();if(!(actor==='master'||actor===cfg.treasurerId))fail('정산 담당자만 분류할 수 있습니다.');
    const value=legacyClassificationData(input,{config:cfg,source:{...e.data(),id:sourceId}});tx.set(record,value);});return sourceId;
  },
  async correctClassification(t,sourceId,input,expected){const actor=await own(t);if(!id(sourceId)||!expected)fail('정정할 기록 확인');const source=doc('trips',t,'expenses',sourceId),record=doc('trips',t,'accountingClassifications',sourceId);
   await db.runTransaction(f,async tx=>{const [c,e,r]=await Promise.all([tx.get(conf(t)),tx.get(source),tx.get(record)]);if(!c.exists()||!e.exists()||!r.exists()||e.data().amount!==expected.amount||JSON.stringify(sortDeep(r.data()))!==JSON.stringify(sortDeep(expected.classification)))fail('원본 또는 분류가 변경되었습니다. 다시 확인하세요.');const cfg=c.data();if(!(actor==='master'||actor===cfg.treasurerId))fail('정산 담당자만 정정할 수 있습니다.');tx.set(record,correctedClassification(input,{config:cfg,source:{...e.data(),id:sourceId},previous:r.data(),actor}));});
  },
  async voidRecordedFact(t,kind,sourceId,reason,expected){const actor=await own(t);if(!['expense','transfer'].includes(kind)||!id(sourceId)||!expected)fail('정정할 기록 확인');const source=doc('trips',t,kind==='expense'?'accountingExpenses':'accountingTransfers',sourceId),record=doc('trips',t,kind==='expense'?'accountingExpenseVoids':'accountingTransferVoids',sourceId);
   await db.runTransaction(f,async tx=>{const [c,e,r]=await Promise.all([tx.get(conf(t)),tx.get(source),tx.get(record)]);if(!c.exists()||!c.data().locked||!e.exists()||r.exists()||JSON.stringify(sortDeep(e.data()))!==JSON.stringify(sortDeep(expected)))fail('이미 정정했거나 기록이 변경되었습니다. 다시 확인하세요.');const cfg=c.data();if(!(actor==='master'||actor===cfg.treasurerId))fail('정산 담당자만 정정할 수 있습니다.');if(e.data().archived||kind==='expense'&&e.data().approval!=='confirmed')fail('확정된 기록만 정정할 수 있습니다.');tx.set(record,voidData({sourceId,reason,actor,date:inputDate()}));});
  },
  async addShared(t,input,operationId=null){return append(t,'accountingExpenses',input,sharedExpenseData,operationId);},
  async addTransfer(t,input,operationId=null){return append(t,'accountingTransfers',input,transferData,operationId);},
  async reviseSharedFx(t,recordId,input,expected){const actor=await own(t);if(!id(recordId)||!expected?.fx)fail('외화 지출 확인');const r=doc('trips',t,'accountingExpenses',recordId),v=doc('trips',t,'accountingExpenseVoids',recordId);
   await db.runTransaction(f,async tx=>{const [c,e,voided]=await Promise.all([tx.get(conf(t)),tx.get(r),tx.get(v)]);if(!c.exists()||!c.data().locked||!(actor==='master'||actor===c.data().treasurerId)||!e.exists()||voided.exists()||e.data().approval!=='confirmed'||e.data().archived||JSON.stringify(sortDeep(e.data()))!==JSON.stringify(sortDeep(expected)))fail('확정 외화 기록이 변경되었거나 정정 권한이 없습니다.');
    const next=fxMatchesAmount(input.fx,money(input.amount));if(input.amount===0||JSON.stringify(sortDeep(next))!==JSON.stringify(sortDeep(reviseFx(e.data().fx,next.payment))))fail('외화 변경 이력을 확인하세요.');tx.update(r,{fx:next,amount:input.amount});});
  },
  async reviewAdvance(t,recordId,approval){if(!id(recordId)||!['confirmed','rejected'].includes(approval))fail('확인 상태를 선택하세요.');const actor=await own(t),r=doc('trips',t,'accountingExpenses',recordId);
   await db.runTransaction(f,async tx=>{const [c,e]=await Promise.all([tx.get(conf(t)),tx.get(r)]);if(!c.exists()||!c.data().locked||!(actor==='master'||actor===c.data().treasurerId)||!e.exists()||e.data().approval!=='pending'||e.data().kind!=='advance'||e.data().archived)fail('확인할 지출을 다시 확인하세요.');tx.update(r,{approval});});
  },
  async listPrivate(t){const m=await own(t);return (await db.getDocsFromServer(col('trips',t,'privateExpenses',m,'items'))).docs.map(x=>({...x.data(),id:x.id}));},
  async savePrivate(t,input,recordId=null){const m=await own(t),k=recordId??randomId();if(!id(k))fail('기록 확인');const v=privateExpenseData(input),r=doc('trips',t,'privateExpenses',m,'items',k);await db.runTransaction(f,async tx=>{const old=await tx.get(r);if(old.exists()!==!!recordId)fail('기록 상태가 변경되었습니다.');const prior=old.exists()?old.data().fx:null;if(prior&&!v.fx)fail('외화 원본을 제거할 수 없습니다.');if(v.fx&&JSON.stringify(sortDeep(v.fx))!==JSON.stringify(sortDeep(reviseFx(prior,v.fx.payment))))fail('외화 변경 이력 확인');tx.set(r,v);});return k;}
 };
}

export function sharedExpenseData(input,{config,actor,manager=false}){
 if(!config?.locked)fail('여행비 설정을 먼저 완료하세요.');
 const p=config.policy,ids=config.participantIds,kind=input.kind,payerId=input.payerId,beneficiaryId=input.beneficiaryId??'';
 if(!['advance','commonFund','personalFund'].includes(kind)||!p.shared||!id(actor))fail('지출 종류를 확인하세요.');
 if(!manager&&(kind!=='advance'||payerId!==actor||!ids.includes(actor)))fail('내가 대신 낸 돈만 입력할 수 있습니다.');
 if(kind==='advance'&&(!ids.includes(payerId)&&payerId!==config.treasurerId))fail('결제자 확인');
 if(kind!=='advance'&&(!p.fund||payerId!==config.treasurerId||!id(payerId)))fail('공금 사용 확인');
 if(kind==='personalFund'&&(!p.personalFund||(!ids.includes(beneficiaryId)&&beneficiaryId!==config.treasurerId)))fail('개인 부담자 확인');
 if(kind!=='personalFund'&&beneficiaryId!=='')fail('개인 부담자 확인');
 const date=String(input.date??'');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)fail('날짜 확인');
 const amount=money(input.amount);if(amount===0)fail('금액을 입력하세요.');
 const place=kind==='personalFund'?'':text(input.place,160),memo=kind==='personalFund'?'':text(input.memo,1000);if(kind!=='personalFund'&&!place)fail('사용처를 입력하세요.');
 const fx=input.fx===undefined?null:fxMatchesAmount(input.fx,amount);if(fx?.history.length)fail('신규 외화 기록은 변경 이력 없이 시작합니다.');return {kind,payerId,beneficiaryId,date,amount,place,memo,recordedBy:actor,approval:manager?'confirmed':'pending',archived:false,...(fx?{fx}:{})};
}
export function transferData(input,{config,actor,manager=false}){
 if(!config?.locked||!manager||!id(actor))fail('정산 담당자만 실제 입출금을 기록할 수 있습니다.');
 const p=config.policy,ids=config.participantIds,kind=input.kind,memberId=input.memberId,recipientId=input.recipientId??'';
 if(!id(memberId)||(!ids.includes(memberId)&&memberId!==config.treasurerId))fail('정산 대상 확인');
 if(kind==='direct'){if(p.fund||!p.shared||!id(recipientId)||recipientId===memberId||(!ids.includes(recipientId)&&recipientId!==config.treasurerId))fail('직접 송금 상대 확인');}
 else if(!p.fund||!['contribution','refund','reimbursement','personalRepayment'].includes(kind)||recipientId!=='')fail('공금 입출금 종류 확인');
 const amount=money(input.amount);if(amount===0)fail('금액을 입력하세요.');
 const date=String(input.date??'');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)fail('날짜 확인');
 return {kind,memberId,recipientId,amount,date,recordedBy:actor,archived:false};
}

export function legacyClassificationData(input,{config,source}){
 if(!config?.locked||!id(source?.id)||source.archived===true)fail('분류할 원본 지출 확인');
 const value={sourceId:source.id,kind:input.kind,payerId:input.payerId??'',beneficiaryId:input.beneficiaryId??''};
 // Use the same validation and source amount as settlement; do not accept a second amount or FX.
 projectGroupLedger({config,legacyExpenses:[source],classifications:[value]});
 return value;
}

const inputDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
export function correctedClassification(input,{config,source,previous,actor}){
 const next=legacyClassificationData(input,{config,source}),reason=text(input.reason,160);
 if(!reason||!id(actor)||previous.sourceId!==source.id)fail('정정 이유와 원본을 확인하세요.');
 if(['kind','payerId','beneficiaryId'].every(k=>next[k]===previous[k]))fail('변경된 분류가 없습니다.');
 const history=previous.history??[];if(!Array.isArray(history)||history.length>=8)fail('분류 정정 이력 한도 · 관리자 확인 필요');
 return {...next,history:[...history,{kind:previous.kind,payerId:previous.payerId,beneficiaryId:previous.beneficiaryId,reason,recordedBy:actor,date:inputDate()}]};
}
export function voidData({sourceId,reason,actor,date}){
 reason=text(reason,160);if(!id(sourceId)||!id(actor)||!reason||!/^\d{4}-\d{2}-\d{2}$/.test(date))fail('정정 기록 확인');
 return {sourceId,reason,recordedBy:actor,date};
}
