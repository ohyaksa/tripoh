// Display only: accounting meaning and access rights are never inferred from color.
const PERSONAL=['peach','violet','mint','rose','amber','slate','lime','teal'];
export function participantTone(id){let h=2166136261;for(const c of String(id??'')){h=Math.imul(h^c.codePointAt(0),16777619);}return PERSONAL[(h>>>0)%PERSONAL.length];}
export function expenseTags(kind,{payerId='',beneficiaryId='',ownerId='',name=id=>id||'미확인'}={}){
 const person=(id,suffix)=>({tone:participantTone(id),label:name(id)+' · '+suffix});
 switch(kind){
  case 'commonFund':return [{tone:'common',label:'공금'},{tone:'shared',label:'공동비용'}];
  case 'advance':return [{tone:'shared',label:'공동비용'},person(payerId,'대신 결제')];
  case 'personalFund':return [{tone:'common',label:'공금'},person(beneficiaryId,'개인비용')];
  case 'personal':return [person(ownerId,'개인비용')];
  case 'exclude':return [{tone:'neutral',label:'공동정산 제외'}];
  default:return [{tone:'neutral',label:'분류 필요'}];
 }
}
export function transferTags(kind,{memberId,recipientId,name=id=>id||'미확인'}){
 const person=(id,suffix)=>({tone:participantTone(id),label:name(id)+' · '+suffix});
 return kind==='direct'?[person(memberId,'보낸 사람'),person(recipientId,'받은 사람')]:[{tone:'common',label:'공금'},person(memberId,'입출금 대상')];
}
export function mountLedgerTags(parent,tags){
 const box=document.createElement(parent.tagName==='SUMMARY'?'span':'div');box.className='ledger-color-tags';
 for(const {tone,label} of tags){const e=document.createElement('span');e.className='ledger-color-tag';e.dataset.tone=tone;e.textContent=label;box.append(e);}
 parent.append(box);return box;
}
export function renderCostGuide(parent){
 const d=document.createElement('details');d.className='ledger-cost-guide';d.open=false;const s=document.createElement('summary');s.textContent='공금과 개인비용, 어떻게 구분할까요?';d.append(s);
 const examples=[
  ['commonFund','함께 먹은 식사 · 모은 회비에서 결제','모든 참가자가 공동 부담'],
  ['advance','한 사람이 함께 먹은 식사비를 대신 결제','공동 부담 + 대신 낸 사람에게 정산'],
  ['personal','내 돈으로 내 커피 구입','본인만 부담 · 나만 보는 기록'],
  ['personalFund','모은 회비에서 개인 기념품 구입','공금에서 차감 · 해당 사람만 부담']
 ];
 for(const [kind,label,detail] of examples){const row=document.createElement('div');row.className='ledger-guide-row';mountLedgerTags(row,expenseTags(kind,{payerId:'example-a',beneficiaryId:'example-b',ownerId:'example-b',name:id=>id==='example-a'?'김하나(예시)':'이두리(예시)'}));const p=document.createElement('strong');p.textContent=label;row.append(p);const small=document.createElement('small');small.textContent=detail;row.append(small);d.append(row);}
 parent.append(d);return d;
}
