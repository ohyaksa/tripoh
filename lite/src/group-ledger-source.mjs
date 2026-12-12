import {groupSettlement} from './group-settlement.mjs';
const kinds=new Set(['commonFund','advance','personalFund','exclude']);
const validId=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
const fail=m=>{throw Error(m);};
const amount=v=>{if(!Number.isSafeInteger(v)||v<0||v>1e12)fail('원본 지출 금액 확인');return v;};
// Classification is a reference to a legacy fact, never a second monetary record.
// No activation, migration, or write is performed by this pure projection.
export function projectGroupLedger({config,legacyExpenses=[],classifications=[],sharedExpenses=[],transfers=[],expenseVoids=[],transferVoids=[]}){
 if(!config?.policy?.shared||!Array.isArray(config.participantIds))fail('공동 여행비 설정 확인');
 if(![legacyExpenses,classifications,sharedExpenses,transfers,expenseVoids,transferVoids].every(Array.isArray))fail('여행비 자료 확인');
 const allowed=new Set([...config.participantIds,...(config.treasurerId?[config.treasurerId]:[])]);
 const legacy=new Map(),labels=new Map(),sharedIds=new Set(),out=[],excluded=[],unclassified=[];
 const voidIds=(records,voids)=>{const ids=new Set(records.map(r=>r.id)),seen=new Set();for(const v of voids){if(!validId(v.sourceId)||!ids.has(v.sourceId)||seen.has(v.sourceId)||typeof v.reason!=='string'||!v.reason.trim()||!validId(v.recordedBy))fail('정정 기록 확인');seen.add(v.sourceId);}return seen;};
 const voidExpenses=voidIds(sharedExpenses,expenseVoids),voidTransfers=voidIds(transfers,transferVoids);
 for(const e of legacyExpenses){if(!validId(e.id)||legacy.has(e.id))fail('기존 지출 식별 정보 중복');legacy.set(e.id,e);}
 for(const c of classifications){
  if(!validId(c.sourceId)||labels.has(c.sourceId)||!legacy.has(c.sourceId)||!kinds.has(c.kind))fail('기존 지출 분류 확인');
  if(Object.keys(c).some(k=>!['sourceId','kind','payerId','beneficiaryId','history'].includes(k)))fail('분류에 원본 금액을 따로 기록하지 않습니다.');
  if(c.history!==undefined&&(!Array.isArray(c.history)||c.history.length>8||c.history.some(h=>!kinds.has(h.kind)||typeof h.reason!=='string'||!h.reason.trim()||!validId(h.recordedBy))))fail('분류 정정 이력 확인');
  labels.set(c.sourceId,c);
 }
 for(const e of legacy.values()){
  if(e.archived===true)continue;
  const c=labels.get(e.id);amount(e.amount);
  if(!c){unclassified.push(e.id);continue;}
  if(c.kind==='exclude'){if(c.payerId||c.beneficiaryId)fail('제외 분류 확인');excluded.push(e.id);continue;}
  const p=config.policy,beneficiaryId=c.beneficiaryId??'';
  if(c.kind==='advance'&&(!allowed.has(c.payerId)||beneficiaryId))fail('대신 결제한 사람 확인');
  if(c.kind!=='advance'&&(!p.fund||!config.treasurerId||c.payerId!==config.treasurerId))fail('공금 결제 확인');
  if(c.kind==='personalFund'&&(!p.personalFund||!allowed.has(beneficiaryId)))fail('개인 부담자 확인');
  if(c.kind==='commonFund'&&beneficiaryId)fail('공동 지출 분류 확인');
  out.push({id:'legacy-'+e.id,sourceId:e.id,source:'legacy',kind:c.kind,payerId:c.payerId,beneficiaryId,amount:e.amount,...(e.fx?{fx:e.fx}:{}),approval:'confirmed'});
 }
 for(const e of sharedExpenses){
  if(!validId(e.id)||sharedIds.has(e.id))fail('공동 지출 식별 정보 중복');
  sharedIds.add(e.id);if(e.archived===true||voidExpenses.has(e.id))continue;
  if(Object.hasOwn(e,'sourceId')||Object.hasOwn(e,'legacyExpenseId'))fail('기존 지출은 새 지출로 다시 등록할 수 없습니다.');
  if(!['commonFund','advance','personalFund'].includes(e.kind))fail('공동 지출 유형 확인');
  if(e.kind!=='advance'&&!config.policy.fund||e.kind==='personalFund'&&!config.policy.personalFund)fail('여행비 사용 방식 확인');
  out.push({...e,id:'shared-'+e.id,source:'shared'});
 }
 // Keep source IDs distinct, even if document IDs from independent collections match.
 const result=groupSettlement({participants:config.participantIds,treasurerId:config.treasurerId,expenses:out.map((e,i)=>({...e,id:String(i+1)})),transfers:transfers.filter(t=>!voidTransfers.has(t.id))});
 const rows=out.map((e,i)=>({...e,calculationId:String(i+1)}));
 return {rows,excluded,unclassified,voidedExpenseIds:[...voidExpenses],voidedTransferIds:[...voidTransfers],result:{...result,canFinalize:result.canFinalize&&!unclassified.length},unclassifiedCount:unclassified.length};
}
