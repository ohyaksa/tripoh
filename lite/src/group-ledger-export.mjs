import {projectGroupLedger} from './group-ledger-source.mjs';
import {buildWorkbook} from './excel-workbook.mjs';
import {currencyScale,displayRateUnit,fxMatchesAmount} from './expense-fx.mjs';
const K={advance:'대신 낸 공동비용',commonFund:'공금 공동비용',personalFund:'공금 개인비용',exclude:'정산 제외'};
const T={contribution:'회비 받음',refund:'회비 반환',reimbursement:'대납 상환',personalRepayment:'개인비용 상환',direct:'참가자 간 송금'};
const F=['통화','외화 원금','결제수단','환율 기준 단위','적용 환율(원)','기준일','환율 출처','확정 청구액(원)','외화 변경 이력(JSON)'];
const fxCols=r=>{if(!r.fx)return F.map(()=> '');const f=fxMatchesAmount(r.fx,r.amount),p=f.payment,u=displayRateUnit(p.currency);return [p.currency,p.foreignMinor/currencyScale(p.currency),p.method,u,p.rateMicros*u/1e6,p.rateDate,p.source,p.billedKrw,JSON.stringify(f.history)];};
const nm=(c,id)=>id?(c.labels?.[id]??(id==='master'?'마스터':'미확인 참가자')):'';
export function groupLedgerSheets({trip,config,data,exportedAt=new Date().toISOString()}){
 if(!config?.locked||!trip?.id||!data)throw Error('공동정산 자료 확인');
 const keys=['legacyExpenses','classifications','expenses','transfers','expenseVoids','transferVoids'];if(keys.some(k=>!Array.isArray(data[k])))throw Error('전체 공동 장부 자료 확인');
 const p=projectGroupLedger({config,legacyExpenses:data.legacyExpenses,classifications:data.classifications,sharedExpenses:data.expenses,transfers:data.transfers,expenseVoids:data.expenseVoids,transferVoids:data.transferVoids}),x=p.result;
 const expVoid=new Map(data.expenseVoids.map(r=>[r.sourceId,r])),transVoid=new Map(data.transferVoids.map(r=>[r.sourceId,r])),cls=new Map(data.classifications.map(r=>[r.sourceId,r]));
 const showExpense=(r,c,source,state)=>[source,r.id,r.date??r.spentDate??'',K[c.kind]??'미분류',nm(config,c.payerId),nm(config,c.beneficiaryId),c.kind==='personalFund'?'':r.place??'',r.amount,...fxCols(r),state];
 const expenseRows=[];
 for(const r of data.legacyExpenses){const c=cls.get(r.id);if(!c||c.kind==='exclude')continue;expenseRows.push(showExpense(r,c,'기존 원본',r.archived?'보관':'반영'));}
 for(const r of data.expenses)expenseRows.push(showExpense(r,r,'공동장부',r.archived?'보관':expVoid.has(r.id)?'오입력 제외':r.approval==='pending'?'확인 대기':r.approval==='rejected'?'반려':'반영'));
 return [
 {name:'정산안내',rows:[['항목','내용'],['여행명',trip.name],['출력 시각',exportedAt],['목적','조회용 계산 보고서 · 전체 백업 아님'],['범위','공동 장부 및 분류된 기존 원본만 · 본인 전용 개인 가계부 제외'],['주의','서버에서 조회한 자료 기준 · 다른 사람의 동시 편집으로 변경 가능'],['상태','최종 확정 아님'],['미분류 건수',p.unclassifiedCount],['미확인 대납 건수',x.pending.length],['카드 청구액 미확정 건수',x.estimated.length],['오입력 제외 건수',p.voidedExpenseIds.length+p.voidedTransferIds.length],['함께 쓴 돈(원)',x.common],['공금 개인사용(원)',x.fundPersonal],['공금 잔액(원)',x.fundBalance]]},
 {name:'참가자정산',rows:[['참가자ID','이름','회비 납부','공동 부담','대신 낸 돈','공금 개인사용','회비 반환','대납 상환','개인비용 상환','직접 보낸 돈','직접 받은 돈','돌려받을 돈','더 낼 돈'],...x.balances.map(r=>[r.memberId,nm(config,r.memberId),r.contributed,r.commonShare,r.advanced,r.personalFund,r.refund,r.reimbursement,r.personalRepayment,r.directPaid,r.directReceived,Math.max(0,r.net),Math.max(0,-r.net)])]},
 {name:'정산지출',rows:[['원본 종류','기록ID','날짜','비용 구분','결제자','개인 부담자','사용처','금액(원)',...F,'반영 상태'],...expenseRows]},
 {name:'입출금',rows:[['기록ID','날짜','종류','대상·보낸 사람','받은 사람','금액(원)','상태'],...data.transfers.map(r=>[r.id,r.date,T[r.kind]??'미확인',nm(config,r.memberId),nm(config,r.recipientId),r.amount,r.archived?'보관':transVoid.has(r.id)?'오입력 제외':'반영'])]},
 {name:'기존지출분류',rows:[['원본ID','구분','결제자','개인 부담자','이전 분류 이력(JSON)'],...data.classifications.map(c=>[c.sourceId,K[c.kind],nm(config,c.payerId),nm(config,c.beneficiaryId),JSON.stringify(c.history??[])]),...p.unclassified.map(id=>[id,'미분류','','',''])]},
 {name:'오입력정정',rows:[['원본 종류','원본ID','날짜','정정자','사유'],...data.expenseVoids.map(r=>['지출',r.sourceId,r.date,nm(config,r.recordedBy),r.reason]),...data.transferVoids.map(r=>['입출금',r.sourceId,r.date,nm(config,r.recordedBy),r.reason])]}
 ];
}
export function privateLedgerSheets({trip,ownerName,records,exportedAt=new Date().toISOString()}){
 if(!trip?.id||!Array.isArray(records))throw Error('내 개인 가계부 확인');
 return [{name:'사용안내',rows:[['항목','내용'],['여행명',trip.name],['이름',ownerName],['출력 시각',exportedAt],['목적','본인 전용 개인지출 조회용 · 백업 아님'],['주의','개인정보 포함 · 안전한 장소에 보관']]},{name:'나만의가계부',rows:[['기록ID','날짜','사용처','금액(원)',...F,'메모','상태'],...records.map(r=>[r.id,r.date,r.place,r.amount,...fxCols(r),r.memo,r.archived?'보관':'활성'])]}];
}
export const buildGroupLedgerWorkbook=input=>buildWorkbook(groupLedgerSheets(input));
export const buildPrivateLedgerWorkbook=input=>buildWorkbook(privateLedgerSheets(input));
export function downloadLedgerWorkbook(bytes,filename){const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
