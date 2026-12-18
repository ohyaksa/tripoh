// TripOh Lite: pure helpers. No authorization is trusted to this client module.
export const canonicalEmail = value => String(value??'').trim().toLowerCase();
export const validEmail = value => /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(value) && value.length<=254;
export const MAX_MEMBER_GROUPS=8;
export function memberGroups(m){return Array.isArray(m?.groupIds)?m.groupIds.slice():m?.groupId?[m.groupId]:[];}
export function inMemberGroup(m,g){return memberGroups(m).includes(g);}
export function representativeIds(g){return Array.isArray(g?.representativeMemberIds)?g.representativeMemberIds.slice():g?.representativeMemberId?[g.representativeMemberId]:[];}
export function memberInput({email,name,groupId,groupIds,memberId,active=true}) {
  email=canonicalEmail(email); name=String(name??'').trim(); groupId=String(groupId??'').trim();
  if(!validEmail(email)||!name||name.length>80||!/^[-\w]{1,80}$/.test(groupId)||!/^[-\w]{16,80}$/.test(memberId)||typeof active!=='boolean') throw Error('회원 이름·이메일·그룹을 확인하세요.');
  const row={email,name,groupId,memberId,active};if(groupIds!==undefined){if(!Array.isArray(groupIds)||groupIds.length<1||groupIds.length>MAX_MEMBER_GROUPS||groupIds.some(g=>typeof g!=='string'||!/^[-\w]{1,80}$/.test(g))||new Set(groupIds).size!==groupIds.length||!groupIds.includes(groupId))throw Error('소속 그룹은 중복 없이 1~8개를 지정하세요.');row.groupIds=groupIds.slice();}return row;
}
export function randomId(){const b=crypto.getRandomValues(new Uint8Array(24));return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('')}
export const validKakaoPlaceUrl=v=>typeof v==='string'&&v.length<=256&&/^https:\/\/(?:kko\.to\/[A-Za-z0-9_-]{1,128}|place\.map\.kakao\.com\/[0-9]{1,24}|map\.kakao\.com\/link\/map\/[0-9]{1,24})$/.test(v);
export const validToken = x=>typeof x==='string'&&/^[a-f0-9]{48}$/.test(x);
const str=(v,max=160)=>String(v??'').slice(0,max);
const money=v=>{const n=Number(v);return Number.isSafeInteger(n)&&n>=0?n:0;};
const categoryAlias={'식비':'식당','카페·간식':'카페/간식','교통·주유·주차':'교통비','관광·입장·체험':'관광비/입장료','관광·입장료':'관광비/입장료','통신·보험':'통신/보험비','지인 선물':'지인 선물비용','대리구매':'타인 물건 구입비용','기타':'기타비용'};
export const category=v=>categoryAlias[v]??str(v,60);
// Explicitly select public fields. Free-text place/title can still be sensitive: preview before sharing.
// Do not infer ownership of legacy unscoped notices or photos. No receipts, payers, phone numbers, notes, member IDs, internal IDs.
export function projectShare(state,tripId){
  const t=state.trips?.find(x=>x.id===tripId);if(!t)throw Error('선택 여행 없음');
  const schedules=(state.schedules??[]).filter(s=>s.tripId===tripId).map(s=>({day:money(s.day),time:str(s.time,12),place:str(s.place),category:str(s.category,60),budgetCategory:category(s.budgetCategory),budget:money(s.budget),lat:Number.isFinite(s.lat)&&Math.abs(s.lat)<=90&&Number.isFinite(s.lng)&&Math.abs(s.lng)<=180?s.lat:null,lng:Number.isFinite(s.lat)&&Math.abs(s.lat)<=90&&Number.isFinite(s.lng)&&Math.abs(s.lng)<=180?s.lng:null})).sort((a,b)=>a.day-b.day||a.time.localeCompare(b.time));
  const expenses=(state.expenses??[]).filter(e=>e.tripId===tripId).map(e=>({stage:str(e.stage,30),category:category(e.cat),place:str(e.place),amount:money(e.amount)}));
  const notices=(state.notices??[]).filter(n=>n.tripId===tripId).slice(0,5).map(n=>({title:str(n.title,30),body:str(n.body,300),date:str(n.date,20)}));
  const total=(xs,k)=>xs.reduce((a,x)=>a+x[k],0);
  const exclude=new Set(['쇼핑','지인 선물비용','타인 물건 구입비용']);
  // Legacy ambiguous mixed category cannot be reliably split; flag instead of silently estimating.
  const ambiguous=[...schedules.map(x=>x.budgetCategory),...expenses.map(x=>x.category)].some(x=>x==='쇼핑·기념품'||x==='기념품·쇼핑');
  const stats={budget:total(schedules,'budget'),actual:total(expenses,'amount'),pureBudget:ambiguous?null:total(schedules.filter(x=>!exclude.has(x.budgetCategory)),'budget'),pureActual:ambiguous?null:total(expenses.filter(x=>!exclude.has(x.category)),'amount')};
  const result={schema:1,active:true,trip:{name:str(t.name),region:str(t.region),start:str(t.start,10),end:str(t.end,10),...(['domestic','kr','overseas','global'].includes(t.scope)?{scope:['domestic','kr'].includes(t.scope)?'domestic':'overseas'}:{})},schedules,expenses,notices,stats};
  if(t.route&&state.serverTripId===tripId&&typeof state.publicRoute==='string'&&state.publicRoute){
   if(state.publicRoute.length>12000)throw Error('확정 방문 경로가 너무 깁니다. 공유 범위를 확인하세요.');
   result.trip.routeText=state.publicRoute;
  }
  if(new TextEncoder().encode(JSON.stringify(result)).length>300_000)throw Error('공유 자료가 너무 큽니다. 여행 자료 분할이 필요합니다.');
  return result;
}
export function checkConfig(c){if(!c?.projectId||!c?.apiKey||!c?.appId||!c?.authDomain||c.projectId==='group-trip-app-754ca'||c.projectId.startsWith('REPLACE'))throw Error('별도 TripOh 개발 Firebase 설정 필요. 기존 V1.5 서버 연결 금지.');return c;}
