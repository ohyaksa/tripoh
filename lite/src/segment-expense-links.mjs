// Private metadata only. Financial records and settlement classifications remain authoritative.
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
export function expenseTarget(services,serviceId){
 const r=services.find(x=>x.id===serviceId);
 if(!r||r.archived)throw Error('활성 예약 또는 교통·숙박 정보 확인');
 if(r.kind==='stay'&&r.includedInTransport)throw Error('운송요금 포함 숙박은 교통 또는 해당 교통 예약에 연결하세요.');
 if(r.kind==='reservation'&&r.type==='stay'&&services.some(s=>!s.archived&&s.kind==='stay'&&s.reservationId===r.id&&s.includedInTransport))throw Error('운송요금 포함 숙박 예약은 교통 예약에 연결하세요.');
 if(r.reservationId){
  const b=services.find(x=>x.id===r.reservationId);
  if(!b||b.archived||b.segmentId!==r.segmentId||b.kind!=='reservation')throw Error('연결 예약 확인');
  return expenseTarget(services,b.id);
 }
 return r;
}
export function validateExpenseLinks(links,services,expenses){
 if(!Array.isArray(links)||!Array.isArray(services)||!Array.isArray(expenses))throw Error('지출 연결 목록 확인');
 const ss=new Map(services.map(r=>[r.id,r])),es=new Set(expenses.map(r=>r.id)),seen=new Set();
 for(const r of links){
  if(!r||Object.keys(r).sort().join()!=='id,segmentId,serviceId'||!id(r.id)||!id(r.serviceId)||!id(r.segmentId)||seen.has(r.id)||!es.has(r.id)||ss.get(r.serviceId)?.segmentId!==r.segmentId)throw Error('지출 연결 원본 누락 또는 중복');
  seen.add(r.id);
 }
 return links;
}
export function expenseLinkDocument(target){return {serviceId:target.id,segmentId:target.segmentId};}
export function expenseLinkView(links,services,expenses){
 validateExpenseLinks(links,services,expenses);
 const es=new Map(expenses.map(r=>[r.id,r]));
 return links.map(l=>({...l,expense:es.get(l.id)}));
}
export function expenseCategory(target){
 const type=target.kind==='reservation'?target.type:target.kind;
 return {transport:'교통비',stay:'숙박비',rental:'교통비',attraction:'관광비/입장료',restaurant:'식당'}[type]??'기타비용';
}
