// Isolated group settlement arithmetic. No persistence, authorization or implied actual payments.
const MAX=1000000000000;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const money=v=>{if(!Number.isSafeInteger(v)||v<0||v>MAX)throw Error('원화 금액 확인');return v;};
const add=(a,b)=>{const v=a+b;if(!Number.isSafeInteger(v)||Math.abs(v)>MAX)throw Error('합계 범위 확인');return v;};
export const KINDS=Object.freeze(['personal','commonFund','advance','personalFund']);
export const TRANSFERS=Object.freeze(['contribution','refund','reimbursement','personalRepayment','direct']);
export function groupSettlement({participants,treasurerId,expenses=[],transfers=[]}){
 if(!Array.isArray(participants)||participants.length<1||participants.length>1000||participants.some(x=>!id(x))||new Set(participants).size!==participants.length||!(treasurerId===''||id(treasurerId)))throw Error('실제 여행 참가자 및 총무 확인');
 if(!Array.isArray(expenses)||!Array.isArray(transfers))throw Error('정산 자료 확인');
 const rows=new Map(participants.map(memberId=>[memberId,{memberId,contributed:0,commonShare:0,advanced:0,personalFund:0,personalPaid:0,refund:0,reimbursement:0,personalRepayment:0,directPaid:0,directReceived:0}]));
 // A non-participating treasurer may advance funds or be repaid, but has no common share.
 const account=memberId=>{if(!rows.has(memberId)){if(!treasurerId||memberId!==treasurerId)throw Error('정산 대상 참가자 확인');rows.set(memberId,{memberId,contributed:0,commonShare:0,advanced:0,personalFund:0,personalPaid:0,refund:0,reimbursement:0,personalRepayment:0,directPaid:0,directReceived:0});}return rows.get(memberId);};
 const seen=new Set();const unique=(prefix,x)=>{if(!id(x.id)||seen.has(prefix+x.id))throw Error('중복 또는 미확인 기록 ID');seen.add(prefix+x.id);};
 let common=0,fundCommon=0,fundPersonal=0,advanced=0,personal=0,fundBalance=0;
 const unresolved=[],estimated=[],pending=[];
 for(const e of expenses){if(e.archived===true)continue;unique('e:',e);
  const v=money(e.amount);if(!KINDS.includes(e.kind)){unresolved.push(e.id);continue;}if(e.approval==='pending'){pending.push(e.id);continue;}if(e.approval==='rejected')continue;if(e.approval!==undefined&&e.approval!=='confirmed')throw Error('지출 확인 상태를 확인하세요.');
  if(e.fx?.payment?.billedKrw===null&&e.fx.payment.method==='card')estimated.push(e.id);
  if(e.kind==='personal'){const a=account(e.payerId);a.personalPaid=add(a.personalPaid,v);personal=add(personal,v);}
  if(e.kind==='commonFund'){if(!treasurerId||e.payerId!==treasurerId)throw Error('공금 결제 담당자 확인');common=add(common,v);fundCommon=add(fundCommon,v);fundBalance=add(fundBalance,-v);}
  if(e.kind==='advance'){const a=account(e.payerId);a.advanced=add(a.advanced,v);advanced=add(advanced,v);common=add(common,v);}
  if(e.kind==='personalFund'){if(!treasurerId||e.payerId!==treasurerId)throw Error('공금 결제 담당자 확인');const a=account(e.beneficiaryId);a.personalFund=add(a.personalFund,v);fundPersonal=add(fundPersonal,v);fundBalance=add(fundBalance,-v);}
 }
 for(const t of transfers){if(t.archived===true)continue;unique('t:',t);if(!TRANSFERS.includes(t.kind))throw Error('공금 입출금 유형 확인');const v=money(t.amount);if(t.kind==='direct'){if(t.memberId===t.recipientId)throw Error('송금 상대를 확인하세요.');const sender=account(t.memberId),receiver=account(t.recipientId);sender.directPaid=add(sender.directPaid,v);receiver.directReceived=add(receiver.directReceived,v);continue;}const a=account(t.memberId);
  a[t.kind==='contribution'?'contributed':t.kind]=add(a[t.kind==='contribution'?'contributed':t.kind],v);
  fundBalance=add(fundBalance,['contribution','personalRepayment'].includes(t.kind)?v:-v);
 }
 const each=Math.floor(common/participants.length),remainder=common%participants.length;
 // Stable ordered participant IDs, not mutable display name; all won allocated exactly.
 [...participants].sort().forEach((memberId,i)=>{rows.get(memberId).commonShare=each+(i<remainder?1:0);});
 const balances=[...rows.values()].map(a=>({...a,net:a.contributed-a.commonShare+a.advanced-a.personalFund-a.refund-a.reimbursement+a.personalRepayment+a.directPaid-a.directReceived}));
 const netTotal=balances.reduce((s,a)=>add(s,a.net),0);
 if(netTotal!==fundBalance)throw Error('공금 잔액과 개인 정산 합계 불일치');
 return {common,fundCommon,fundPersonal,advanced,personal,fundBalance,balances,unresolved,estimated,pending,canFinalize:!unresolved.length&&!estimated.length&&!pending.length,receivable:balances.reduce((s,a)=>add(s,Math.max(0,a.net)),0),payable:balances.reduce((s,a)=>add(s,Math.max(0,-a.net)),0)};
}
