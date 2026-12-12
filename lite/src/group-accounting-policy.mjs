// Travel-wide choices are not device preferences. This module has no database authority.
export const DEFAULT_POLICY=Object.freeze({shared:false,fund:false,personalFund:false});
export function accountingPolicy(input=DEFAULT_POLICY){
 if(!input||typeof input!=='object'||Object.keys(input).some(k=>!Object.hasOwn(DEFAULT_POLICY,k))||Object.values(input).some(v=>typeof v!=='boolean'))throw Error('여행비 설정 확인');
 const p={...DEFAULT_POLICY,...input};
 if(!p.shared){p.fund=false;p.personalFund=false;}if(!p.fund)p.personalFund=false;return p;
}
export function allowedExpenseKinds(policy,personal=false){
 const p=accountingPolicy(policy);return [...(p.shared?['advance']:[]),...(p.fund?['commonFund']:[]),...(p.personalFund?['personalFund']:[]),...(personal?['personal']:[])];
}
export function changeAccountingPolicy(oldValue,newValue,settlement=null){
 const old=accountingPolicy(oldValue),next=accountingPolicy(newValue);
 // A disabled feature can stop new entry only; historical records remain visible.
 const disabling=(old.shared&&!next.shared)||(old.fund&&!next.fund)||(old.personalFund&&!next.personalFund);
 if(disabling){if(!settlement)throw Error('기존 여행비와 정산 상태를 먼저 확인하세요.');
 if(settlement.fundBalance!==0||settlement.balances?.some(x=>x.net!==0)||settlement.unresolved?.length||settlement.estimated?.length||settlement.pending?.length)throw Error('아직 나눌 돈이 남아 있어 설정을 바꿀 수 없습니다. 먼저 정산을 확인하세요.');}
 return next;
}
