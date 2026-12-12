// Read-only readiness indicator; does not lock or mutate the ledger.
export function settlementStatus(projection){
 const x=projection?.result;
 if(!x||!Array.isArray(x.balances)||!Array.isArray(x.unresolved)||!Array.isArray(x.estimated)||!Array.isArray(x.pending)||!Number.isSafeInteger(x.fundBalance)||!Number.isSafeInteger(projection.unclassifiedCount)||projection.unclassifiedCount<0||x.balances.some(r=>!Number.isSafeInteger(r.net)))throw Error('정산 확인 자료가 불완전합니다.');
 const issues=[];
 if(projection.unclassifiedCount)issues.push({code:'unclassified',count:projection.unclassifiedCount,text:'분류하지 않은 기존 지출'});
 if(x.unresolved.length)issues.push({code:'unresolved',count:x.unresolved.length,text:'확인되지 않은 지출 종류'});
 if(x.pending.length)issues.push({code:'pending',count:x.pending.length,text:'확인할 대납 신청'});
 if(x.estimated.length)issues.push({code:'estimated',count:x.estimated.length,text:'카드 청구액 미확정'});
 const calculationReady=x.canFinalize===true&&issues.length===0;
 const unpaid=x.balances.filter(r=>r.net!==0).length;
 const cashBalanced=x.fundBalance===0;
 return {calculationReady,unpaid,cashBalanced,negativeCash:x.fundBalance<0,readyToClose:calculationReady&&unpaid===0&&cashBalanced,issues};
}
