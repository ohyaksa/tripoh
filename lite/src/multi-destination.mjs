// TO-DEC-009-004 C / 005 A. Pure contract shared by the editor, repository and archives.
export const DESTINATION_SCHEMA=1;
export const MAX_DESTINATIONS=128, MAX_VISITS=366;
export const SEGMENT_TYPES=Object.freeze(['stay','move','mixed']);
// Explicit date lock supersedes legacy confirmation for new scheduling decisions.
export const visitConfirmed=v=>Object.hasOwn(v,'dateLocked')?v.dateLocked===true:v.state==='confirmed';
const fail=m=>{throw Error(m);};
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>{if(!record(v)||Object.keys(v).some(k=>!keys.includes(k)))fail('지원하지 않는 여행지 필드');};
const id=v=>{if(typeof v!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(v))fail('여행지 ID 확인');return v;};
const text=(v,max)=>{if(typeof v!=='string'||v.trim().length>max)fail('여행지 이름 확인');return v.trim().normalize('NFC');};
const nullable=(v,fn)=>v==null?null:fn(v);
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)fail('방문 날짜 확인');return v;};
const zone=v=>{if(typeof v!=='string'||v.length>80)fail('시간대 확인');try{new Intl.DateTimeFormat('en',{timeZone:v});}catch{fail('시간대 확인');}return v;};
const code=(v,n)=>{if(typeof v!=='string'||!(n===2?/^[A-Z]{2}$/:/^[A-Z]{3}$/).test(v))fail('국가·통화 코드 확인');return v;};
const archived=v=>{if(v!==undefined&&typeof v!=='boolean')fail('보관 상태 확인');return v===true;};
export function destinationData(input){
 exact(input,['id','countryCode','region','city','zone','currency','archived']);
 return {id:id(input.id),countryCode:code(input.countryCode,2),region:text(input.region??'',160),city:text(input.city??'',160),zone:nullable(input.zone,zone),currency:nullable(input.currency,v=>code(v,3)),archived:archived(input.archived)};
}
export function visitData(input,trip){
 exact(input,['id','destinationId','order','start','end','state','archived','segmentType','dateLocked']);
 const v={id:id(input.id),destinationId:id(input.destinationId),order:input.order,start:nullable(input.start,date),end:nullable(input.end,date),state:input.state,archived:archived(input.archived)};
 if(Object.hasOwn(input,'segmentType')){if(!SEGMENT_TYPES.includes(input.segmentType))fail('구간 유형 확인');v.segmentType=input.segmentType;}
 if(Object.hasOwn(input,'dateLocked')){if(typeof input.dateLocked!=='boolean')fail('날짜 고정 확인');v.dateLocked=input.dateLocked;}
 const first=date(trip.start),last=date(trip.end);
 if(first>last||!Number.isInteger(v.order)||v.order<0||v.order>=MAX_VISITS||!['confirmed','planned','undecided'].includes(v.state))fail('방문 구간 확인');
 if((v.start&&(v.start<first||v.start>last))||(v.end&&(v.end<first||v.end>last))||(v.start&&v.end&&v.start>v.end)||(visitConfirmed(v)&&(!v.start||!v.end)))fail('방문 기간 확인');
 return v;
}
const unique=(xs,key)=>{const s=new Set();for(const x of xs){const k=key(x);if(s.has(k))fail('중복 여행지 또는 방문 구간');s.add(k);}};
const nameKey=d=>JSON.stringify([d.countryCode,d.region.toLocaleLowerCase('en'),d.city.toLocaleLowerCase('en')]);
export function normalizeDestinationPlan(plan,trip){
 exact(plan,['schema','destinations','visits']);
 if(plan.schema!==DESTINATION_SCHEMA||!Array.isArray(plan.destinations)||!Array.isArray(plan.visits)||plan.destinations.length>MAX_DESTINATIONS||plan.visits.length>MAX_VISITS)fail('여행지 계획 규격 확인');
 const destinations=plan.destinations.map(destinationData),visits=plan.visits.map(v=>visitData(v,trip));
 unique(destinations,d=>d.id);unique(destinations.filter(d=>!d.archived),nameKey);unique(visits,v=>v.id);unique(visits.filter(v=>!v.archived),v=>v.order);
 const byId=new Map(destinations.map(d=>[d.id,d]));
 for(const v of visits){const d=byId.get(v.destinationId);if(!d||(!v.archived&&d.archived))fail('방문 구간의 여행지 연결 확인');}
 return {schema:DESTINATION_SCHEMA,destinations,visits:visits.sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id))};
}
// Preserve legacy raw values; an unknown country or city never receives an invented code.
export function legacyDestinationView(trip){
 return {country:typeof trip.country==='string'?trip.country:'',region:typeof trip.region==='string'?trip.region:'',area:typeof trip.area==='string'?trip.area:'',scope:trip.scope??null,readOnly:true};
}
export function validateDestinationLink(link,plan,{allowArchived=false}={}){
 exact(link,['destinationId','visitId']);
 const destinationId=nullable(link.destinationId,id),visitId=nullable(link.visitId,id);
 if(!destinationId){if(visitId)fail('방문 구간의 여행지 필요');return {destinationId:null,visitId:null};}
 const d=plan.destinations.find(x=>x.id===destinationId);
 if(!d||(!allowArchived&&d.archived))fail('여행지 연결 확인');
 if(visitId){const v=plan.visits.find(x=>x.id===visitId);if(!v||v.destinationId!==destinationId||(!allowArchived&&v.archived))fail('방문 구간 연결 확인');}
 return {destinationId,visitId};
}
// Only a single fully dated confirmed interval may auto-select a visit.
// Any competing dated interval (even a tentative or partial one) requires selection.
// Recommendations are not persisted by this function.
export function suggestDestination({plan,day,manual=null,previousId=null}){
 const when=date(day),active=plan.destinations.filter(d=>!d.archived),ids=new Set(active.map(d=>d.id));
 if(manual!==null)return {...validateDestinationLink(manual,plan),kind:'manual'};
 const candidates=plan.visits.filter(v=>!v.archived&&ids.has(v.destinationId)&&(v.start||v.end)&&(!v.start||v.start<=when)&&(!v.end||when<=v.end));
 if(candidates.length>1)return {kind:'ambiguous',destinationId:null,visitId:null,candidates:candidates.map(v=>v.id)};
 if(candidates.length===1){const v=candidates[0];return {kind:visitConfirmed(v)&&v.start&&v.end?'auto':'recommend',destinationId:v.destinationId,visitId:v.id};}
 if(previousId&&ids.has(previousId))return {kind:'recommend',destinationId:previousId,visitId:null};
 if(active.length===1)return {kind:'recommend',destinationId:active[0].id,visitId:null};
 return {kind:'unknown',destinationId:null,visitId:null};
}
// Reference protection is a pure preflight; transaction and Rules enforcement are separate work.
export function canArchiveDestination(destinationId,plan,schedules=[],expenses=[]){
 id(destinationId);
 if(!plan.destinations.some(d=>d.id===destinationId&&!d.archived))return false;
 return !plan.visits.some(v=>v.destinationId===destinationId&&!v.archived)&&![...schedules,...expenses].some(r=>r.destinationId===destinationId);
}
