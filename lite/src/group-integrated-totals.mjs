import {projectGroupLedger} from './group-ledger-source.mjs';
const sum=rows=>rows.reduce((v,r)=>{if(!Number.isSafeInteger(r.amount)||r.amount<0||!Number.isSafeInteger(v+r.amount))throw Error('지출 합계 확인');return v+r.amount;},0);
export function integratedLedgerTotals(config,data){
 if(!config?.locked||['legacyExpenses','classifications','expenses','transfers','expenseVoids','transferVoids'].some(k=>!Array.isArray(data?.[k])))throw Error('공동 장부 확인');
 const projection=projectGroupLedger({config,legacyExpenses:data.legacyExpenses,classifications:data.classifications,sharedExpenses:data.expenses,transfers:data.transfers,expenseVoids:data.expenseVoids,transferVoids:data.transferVoids});
 const legacy=data.legacyExpenses.filter(r=>!r.archived),added=projection.rows.filter(r=>r.source==='shared'&&r.approval==='confirmed');
 const original=sum(legacy),additional=sum(added),combined=original+additional;if(!Number.isSafeInteger(combined))throw Error('지출 합계 범위 확인');
 return {original,additional,combined,common:projection.result.common,personalFund:projection.result.fundPersonal,fundBalance:projection.result.fundBalance,unclassified:projection.unclassifiedCount,excluded:projection.excluded.length,pending:projection.result.pending.length,estimated:projection.result.estimated.length};
}
