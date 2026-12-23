import {normalizeDestinationPlan,validateDestinationLink,visitConfirmed} from './multi-destination.mjs';
import {FX_CURRENCIES} from './expense-fx.mjs';
export const emptyPlan=()=>({schema:1,destinations:[],visits:[]});
export const validId=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(x);
const valid=n=>Number.isSafeInteger(n)&&n>=0;
export const countries=('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
const names=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(['ko'],{type:'region'}):{of:code=>code};
export const countryName=c=>countries.includes(c)?names.of(c):'국가 미정';
export const label=d=>d?[countryName(d.countryCode),d.region,d.city].filter(Boolean).join(' · '):'여행지 미정';
export const dayDate=(trip,day)=>new Date(Date.parse(trip.start+'T00:00Z')+(day-1)*86400000).toISOString().slice(0,10);
export const currencies=['KRW',...FX_CURRENCIES];
export function checkedPlan(input,trip){
 const plan=normalizeDestinationPlan(input,trip);
 if(!trip.start||!trip.end||trip.start>trip.end)throw Error('여행 기간 확인');
 for(const d of plan.destinations){
  if(!countries.includes(d.countryCode)||d.currency&&!currencies.includes(d.currency))throw Error('국가 코드 또는 지원 통화 확인');
  if(d.zone&&!/^(UTC|[A-Za-z_]+\/[A-Za-z0-9_+\-/]+)$/.test(d.zone))throw Error('IANA 시간대 확인');
  if(['domestic','kr'].includes(trip.scope)&&d.countryCode!=='KR')throw Error('국내 여행은 대한민국을 선택하세요.');
 }
 return plan;
}
export const orderedDestinations=p=>{
 const ids=new Set([...p.visits.filter(v=>!v.archived).map(v=>v.destinationId),...p.destinations.map(d=>d.id)]);
 return [...ids].map(id=>p.destinations.find(d=>d.id===id&&!d.archived)).filter(Boolean);
};
export function routeText(p,{publicOnly=false}={}){
 if(!p)return '';
 const names=new Map(p.destinations.filter(d=>!d.archived).map(d=>[d.id,label(d)]));
 const visits=p.visits.filter(v=>!v.archived&&(!publicOnly||visitConfirmed(v)));
 return (visits.length?visits.map(v=>names.get(v.destinationId)):publicOnly?[]:[...names.values()]).filter(Boolean).join(' → ');
}
export function linkFields(input){
 const d={};
 for(const k of ['destinationId','visitId']){
  if(Object.hasOwn(input,k)){
   if(input[k]!==null&&!validId(input[k]))throw Error('여행지 연결 ID 확인');
   d[k]=input[k];
  }
 }
 if(d.visitId&&!d.destinationId)throw Error('방문 구간의 여행지 필요');
 return d;
}
export function arrivalFields(input){
 if(!Object.hasOwn(input,'arrival'))return {};
 const a=input.arrival;
 if(a===null)return {arrival:null};
 if(!a||!validId(a.destinationId)||Object.keys(a).sort().join()!=='date,destinationId,time'||
    !/^\d{4}-\d{2}-\d{2}$/.test(a.date)||!Number.isFinite(Date.parse(a.date))||new Date(a.date).toISOString().slice(0,10)!==a.date||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.time))throw Error('도착 현지 날짜와 시간을 확인하세요.');
 return {arrival:{destinationId:a.destinationId,date:a.date,time:a.time}};
}
export function expenseVersion(input){
 const o=linkFields(input);
 for(const k of ['routeRevision','recordRevision']){
  if(Object.hasOwn(input,k)){
   if(!valid(input[k]))throw Error('자료 변경번호 확인');
   o[k]=input[k];
  }
 }
 return o;
}
export function assertLink(row,plan,trip,{history=false}={}){
 if(row.arrival){
  const {arrival}=arrivalFields(row);
  validateDestinationLink({destinationId:arrival.destinationId},plan,{allowArchived:history});
  if(!row.destinationId||!row.time)throw Error('출발 여행지와 시각이 필요합니다.');
 }
 const link=validateDestinationLink(linkFields(row),plan,{allowArchived:history});
 if(link.visitId&&row.day&&!history){
  const v=plan.visits.find(x=>x.id===link.visitId),date=dayDate(trip,row.day);
  if(v.start&&date<v.start||v.end&&date>v.end)throw Error(row.place+' · 방문 날짜와 다릅니다. 일정 날짜를 유지하려면 도시만 지정하세요.');
 }
}
export function routeIndex(plan,revision){
 return {revision,destinations:plan.destinations.map(x=>x.id),visits:plan.visits.map(x=>x.id)};
}
export function hydratePlan(trip,destinations,visits){
 const idx=trip.route;
 if(!idx){if(destinations.length||visits.length)throw Error('여행지 목록 누락');return emptyPlan();}
 if(!valid(idx.revision)||!idx.revision||!valid(trip.routeWrite)||Object.keys(idx).some(k=>!['destinations','revision','visits','cover','services','serviceSummaries','bookingSummaries','waypoints'].includes(k))||idx.cover!=null&&(!validId(idx.cover.scheduleId)||!['1','2','3','4','5'].includes(idx.cover.slot)||Object.keys(idx.cover).length!==2))throw Error('여행지 변경번호 확인');
 function ordered(kind,rows){
  const ids=idx[kind],m=new Map(rows.map(x=>[x.id,x]));
  if(!Array.isArray(ids)||ids.length!==rows.length||new Set(ids).size!==ids.length||ids.some(i=>!m.has(i)))throw Error('누락 또는 중복된 여행지·방문 구간');
  return ids.map(i=>m.get(i));
 }
 return checkedPlan({schema:1,destinations:ordered('destinations',destinations),visits:ordered('visits',visits).map((x,order)=>({...x,order}))},trip);
}
export function archivePlan(records){
 const rows=k=>records.filter(r=>r.path.length===4&&r.path[2]===k).map(r=>{
  if(Object.hasOwn(r.data,'id')||Object.hasOwn(r.data,'order'))throw Error('여행지 식별자 중복');
  return {...r.data,id:r.path[3]};
 });
 const t=records.find(r=>r.path.length===2).data;
 const plan=hydratePlan(t,rows('destinations'),rows('visits'));
 const keys=new Set(records.map(r=>r.path.slice(2).join('/')));
 for(const r of rows('expenses')){
  if(r.scheduleId&&!keys.has('schedules/'+r.scheduleId))throw Error('지출의 연결 일정 누락');
  if((r.routeRevision!=null)!==(r.recordRevision!=null)||r.recordRevision!=null&&(!valid(r.recordRevision)||r.recordRevision<1))throw Error('지출 변경번호 확인');
 }
 for(const s of [...rows('schedules'),...rows('expenses')]){
  assertLink(s,plan,t,{history:true});
  if(s.routeRevision!=null&&(!t.route||s.routeRevision>t.route.revision))throw Error('지출 경로 버전 불일치');
 }
 return plan;
}
export const versionPatch=t=>t.route?{routeWrite:t.routeWrite+1}:{};
export const routeConflict=()=>Object.assign(Error('다른 기기에서 경로 또는 일정이 변경되었습니다. 입력은 유지됩니다. 최신 경로와 대조한 뒤 다시 저장하세요.'),{code:'conflict'});
export function requireFresh(t,expected){
 if((t.route||expected?.route)&&(!expected||expected.route?.revision!==t.route?.revision||expected.routeWrite!==t.routeWrite))throw routeConflict();
}
export function routeDelta(previous,next){
 const changes=[];
 for(const kind of ['destinations','visits']){
  const old=new Map(previous[kind].map(x=>[x.id,x]));
  for(const {id,order,...data} of next[kind]){
   const before=old.get(id);
   if(before){
    if(kind==='visits'&&before.destinationId!==data.destinationId)throw Error('방문 여행지는 교체할 수 없습니다. 기존 구간을 보관하고 새로 추가하세요.');
    if(kind==='visits'){
     for(const k of ['segmentType','dateLocked'])if(Object.hasOwn(before,k)&&!Object.hasOwn(data,k))throw Error('기존 구간 설정을 삭제할 수 없습니다.');
     if(['segmentType','dateLocked'].some(k=>Object.hasOwn(before,k)||Object.hasOwn(data,k))&&before.state!==data.state)throw Error('기존 방문 상태는 보존합니다.');
     if(before.dateLocked===true&&(before.start!==data.start||before.end!==data.end))throw Error('날짜 고정을 해제하여 저장한 후 날짜를 수정하세요.');
    }
    if(kind==='destinations'&&['countryCode','region','city'].some(k=>before[k]!==data[k]))throw Error('기존 장소는 보관하고 새 장소를 추가하세요.');
    old.delete(id);
   }
   if(!before||Object.keys(data).some(k=>before[k]!==data[k]))changes.push({kind,id,data,create:!before});
  }
  if(old.size)throw Error('여행지·방문 기록은 삭제할 수 없습니다. 보관을 이용하세요.');
 }
 return changes;
}

