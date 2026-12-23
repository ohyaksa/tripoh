import {normalizeWaypoints,readWaypoints,waypointDelta} from './segment-waypoints.mjs';
import {serviceSummaries,readServiceSummaries,assertSummaryProjection,summaryViews} from './segment-service-summary.mjs';
import {normalizeServices,serviceDelta,serviceDocument,readServiceDocuments} from './segment-service-records.mjs';
import {currencies} from './route-plan.mjs';
import {arrivalFields,assertLink,hydratePlan,emptyPlan,checkedPlan,linkFields,expenseVersion,routeDelta,routeIndex,versionPatch,requireFresh,routeConflict} from './route-plan.mjs';
import {fingerprint} from './trip-watch.mjs';
import {fxMatchesAmount,normalizeExpenseFx,reviseFx} from './expense-fx.mjs';
import {memberGroups,validKakaoPlaceUrl} from './core.mjs';
import {watchTripCore} from './trip-watch.mjs';
// V26: authenticated, server-read trip repository. No fallback to local demo data.
// Session checks improve UX; Firestore Rules are the security boundary.
const id=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(x))throw Error('잘못된 자료 ID');return x;};
const text=(v,max)=>{const s=String(v??'').trim();if(s.length>max)throw Error('입력 길이 초과');return s;};
const cash=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>1e12)throw Error('금액 확인');return n;};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw Error('날짜 확인');return v;};
export function tripData(input){
 const d={groupId:id(input.groupId),name:text(input.name,160),region:text(input.region,160),scope:input.scope,area:text(input.area,80),country:text(input.country,80),start:date(input.start),end:date(input.end),people:Number(input.people),status:input.status};
 if(!d.name||d.start>d.end||!Number.isInteger(d.people)||d.people<1||d.people>1000||!['domestic','overseas','kr'].includes(d.scope)||!['계획중','여행중','완료 대기중','완료대기중','여행완료'].includes(d.status))throw Error('여행 정보 확인');
 return d;
}
export const MAX_ALTERNATIVES=3;
export function alternativeData(input){
 const a={name:text(input.name,160),phone:text(input.phone,60),address:text(input.address,300),budget:cash(input.budget??0),memo:text(input.memo,2000),lat:input.lat==null||input.lat===''?null:Number(input.lat),lng:input.lng==null||input.lng===''?null:Number(input.lng)};
 if(!a.name||((a.lat===null)!==(a.lng===null))||(a.lat!==null&&(!Number.isFinite(a.lat)||!Number.isFinite(a.lng)||Math.abs(a.lat)>90||Math.abs(a.lng)>180)))throw Error('대안 장소 이름·좌표 확인');
 return a;
}
export function replacementData(old,index){
 if(old.archived===true||!Array.isArray(old.alternatives)||!Number.isInteger(index)||index<0||index>=old.alternatives.length)throw Error('선택한 대안 장소를 다시 확인하세요.');
 const chosen=alternativeData(old.alternatives[index]),prior=alternativeData({...old,name:old.place});
 const alternatives=old.alternatives.map((a,i)=>i===index?prior:alternativeData(a));
 const {durationMinutes,bufferMinutes,timeFixed,kakaoPlaceUrl,...previous}=old;return scheduleData({...previous,...(kakaoPlaceUrl!==undefined?{kakaoPlaceUrl:''}:{}),...chosen,place:chosen.name,done:false,manualKm:null,manualMins:null,expenseMemo:'',guideStage:'',alternatives});
}
export function scheduleData(input){
 const d={day:Number(input.day),time:text(input.time,12),place:text(input.place,160),category:text(input.category,80),budgetCategory:text(input.budgetCategory,80),budget:cash(input.budget),address:text(input.address,300),phone:text(input.phone,60),lat:input.lat==null||input.lat===''?null:Number(input.lat),lng:input.lng==null||input.lng===''?null:Number(input.lng),memo:text(input.memo,2000),expenseMemo:text(input.expenseMemo,2000),done:input.done===true};
 if(Object.hasOwn(input,'kakaoPlaceUrl')){const v=input.kakaoPlaceUrl;if(typeof v!=='string'||(v!==''&&!validKakaoPlaceUrl(v)))throw Error('카카오맵 장소 링크 확인');d.kakaoPlaceUrl=v;}
 for(const [key,max,integer] of [['manualKm',40075,false],['manualMins',10080,true]]){if(Object.hasOwn(input,key)){const raw=input[key],v=raw===''||raw==null?null:Number(raw);if(v!==null&&(!Number.isFinite(v)||v<0||v>max||(integer&&!Number.isInteger(v))))throw Error('수동 이동 거리·시간 확인');d[key]=v;}}
 for(const key of ['durationMinutes','bufferMinutes'])if(Object.hasOwn(input,key)){const raw=input[key];const v=raw===null||raw===''?null:typeof raw==='boolean'?NaN:Number(raw);if(v!==null&&(!Number.isInteger(v)||v<0||v>1440))throw Error('체류·여유시간 확인');d[key]=v;}
 if(Object.hasOwn(input,'timeFixed')){if(typeof input.timeFixed!=='boolean'||input.timeFixed&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))throw Error('고정 시각 확인');d.timeFixed=input.timeFixed;}
 if(Object.hasOwn(input,'guideStage')){if(!["","preOverseas","leaveOverseas","krDeparture","foreignArrival","overseasStay","foreignDeparture","krArrival","airportUnknown","preDomestic","leaveDomestic","road","checkin","checkout","domesticStay","returnHome"].includes(input.guideStage))throw Error('여행 상황 확인');d.guideStage=input.guideStage;}
 if(Object.hasOwn(input,'alternatives')){if(!Array.isArray(input.alternatives)||input.alternatives.length>MAX_ALTERNATIVES)throw Error('대안 장소는 최대 3개입니다.');d.alternatives=input.alternatives.map(alternativeData);}
 if(!d.place||!Number.isInteger(d.day)||d.day<1||d.day>366||((d.lat===null)!==(d.lng===null))||(d.lat!==null&&(!Number.isFinite(d.lat)||!Number.isFinite(d.lng)||Math.abs(d.lat)>90||Math.abs(d.lng)>180)))throw Error('일정 정보 확인');
 return {...d,...linkFields(input),...arrivalFields(input)};
}
export function expenseData(input,authorMemberId){
 const d={stage:text(input.stage,40),cat:text(input.cat,80),place:text(input.place,160),amount:cash(input.amount),scheduleId:input.scheduleId?id(input.scheduleId):'',memo:text(input.memo,2000),authorMemberId:id(authorMemberId)};
 if(Object.hasOwn(input,'spentDate'))d.spentDate=input.spentDate===''?'':date(input.spentDate);
 if(Object.hasOwn(input,'spentTime')){const v=String(input.spentTime??'');if(v&&!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v))throw Error('지출 시간 확인');d.spentTime=v;}
 for(const [k,max] of [['address',300],['phone',60],['payer',80]])if(Object.hasOwn(input,k))d[k]=text(input[k],max);
 if(Object.hasOwn(input,'lat')||Object.hasOwn(input,'lng')){const coord=v=>v==null||v===''?null:Number(v);d.lat=coord(input.lat);d.lng=coord(input.lng);if((d.lat===null)!==(d.lng===null)||d.lat!==null&&(!Number.isFinite(d.lat)||!Number.isFinite(d.lng)||Math.abs(d.lat)>90||Math.abs(d.lng)>180))throw Error('지출 장소 좌표 확인');}
 if(!d.place)throw Error('지출 장소 확인');
 if(Object.hasOwn(input,'fx'))d.fx=fxMatchesAmount(input.fx,d.amount);
 return {...d,...expenseVersion(input)};
}
// Exact canonical fields, not just amount/place. Never silently overwrite an existing operation ID.
const sameExpense=(actual,expected)=>actual?.archived!==true&&Object.keys(actual??{}).filter(k=>k!=='archived').length===Object.keys(expected).length&&Object.keys(expected).every(k=>Object.hasOwn(actual,k)&&(k==='fx'?sameFx(actual[k],expected[k]):Object.is(actual[k],expected[k])));
const sameFx=(a,b)=>{try{return JSON.stringify(normalizeExpenseFx(a))===JSON.stringify(normalizeExpenseFx(b));}catch{return false;}};
const syncError=(message,code)=>Object.assign(Error(message),{code});
export function createTravelStore({db,f,session,randomId}){
 const doc=(...p)=>db.doc(f,...p), col=(...p)=>db.collection(f,...p);
 const read=async r=>{const x=await db.getDocFromServer(r);return x.exists()?{...x.data(),id:x.id}:null;};
 const list=async q=>(await db.getDocsFromServer(q)).docs.map(x=>({...x.data(),id:x.id}));
 const master=async()=>{const u=await session();if(u.role!=='master')throw Error('마스터만 관리 가능');return u;};
 const parent=async t=>{await session();const v=await read(doc('trips',id(t)));if(!v)throw Error('여행 없음');return v;};
 const create=async(r,d)=>db.runTransaction(f,async tx=>{if((await tx.get(r)).exists())throw Error('중복 ID');tx.set(r,d);});
 const editable=async(tx,r)=>{const s=await tx.get(r);if(!s.exists()||s.data().archived===true||s.data().status==='여행완료')throw Error('수정 가능한 여행이 아닙니다.');return s.data();};
 const bump=(tx,r,v)=>{if(Object.hasOwn(v,'scheduleRevision')){if(!Number.isSafeInteger(v.scheduleRevision)||v.scheduleRevision<0||v.scheduleRevision>=Number.MAX_SAFE_INTEGER-1)throw Error('일정 변경번호 확인');tx.update(r,{scheduleRevision:v.scheduleRevision+1,...versionPatch(v)});}};
 // Recheck the current document inside the transaction, including on retry.
 const requireMovable=row=>{
  if(row.done===true)throw Error('방문 완료를 먼저 해제하세요.');
  if(row.timeFixed===true)throw Error('시간 고정을 먼저 해제하여 저장하세요.');
 };
 const loadRoute=async trip=>{
  if(!trip.route)return emptyPlan();
  const [destinations,visits]=await Promise.all(['destinations','visits'].map(k=>list(col('trips',id(trip.id),k))));
  const after=await parent(trip.id);
  requireFresh(after,trip);
  return hydratePlan(trip,destinations,visits);
 };
 const loadServices=async(trip,plan)=>{
  await master();
  if(!trip.route)return [];
  const docs=await list(col('trips',id(trip.id),'segmentServices'));
  requireFresh(await parent(trip.id),trip);
  return readServiceDocuments(trip.route.services??[],docs,plan,trip,currencies);
 };
 const loadSummaries=async(trip,plan)=>{
  if(!trip.route||!Object.hasOwn(trip.route,'serviceSummaries'))return [];
  const docs=await list(col('trips',id(trip.id),'segmentServiceSummaries'));
  requireFresh(await parent(trip.id),trip);
  return readServiceSummaries(trip.route.serviceSummaries,docs,plan);
 };
 const loadBookingSummaries=async(trip,plan)=>{
  if(!trip.route||!Object.hasOwn(trip.route,'bookingSummaries'))return [];
  const docs=await list(col('trips',id(trip.id),'segmentBookingSummaries'));
  requireFresh(await parent(trip.id),trip);
  const {readBookingSummaries}=await import('./segment-booking-summary.mjs');
  return readBookingSummaries(trip.route.bookingSummaries,docs,plan);
 };
 const loadWaypoints=async(trip,plan,schedules,privateNotes=false)=>{
  if(privateNotes)await master();
  if(!trip.route?.waypoints)return [];
  const rows=await list(col('trips',id(trip.id),'segmentWaypoints'));
  const notes=privateNotes?await list(col('trips',id(trip.id),'segmentWaypointNotes')):null;
  requireFresh(await parent(trip.id),trip);
  return readWaypoints(trip.route.waypoints,rows,notes,plan,trip,schedules);
 };
 const persistRoute=async(t,input,expected)=>{
  const user=await master(),root=doc('trips',id(t)),base=tripData(input);
  const next=checkedPlan(input.plan??emptyPlan(),base);
  const old=expected?await loadRoute(expected):emptyPlan();
  const edits=routeDelta(old,next);
  const schedules=expected?await list(col('trips',t,'schedules')):[];
  const priorWaypoints=expected?.route?.waypoints?await loadWaypoints(expected,old,schedules,true):[];
  const waypoints=normalizeWaypoints(input.waypoints??priorWaypoints,next,base,schedules);
  const waypointEdits=waypointDelta(priorWaypoints,waypoints);
  if(waypointEdits.length>4)throw Error('경유지는 한 번에 4개까지 변경하세요.');
  const priorServices=expected?.route?.services?await loadServices(expected,old):[];
  const services=normalizeServices(input.services??priorServices,next,base,currencies);
  const serviceEdits=serviceDelta(priorServices,services);
  const priorSummaries=expected?.route?.serviceSummaries?await loadSummaries(expected,old):[];
  if(expected?.route?.serviceSummaries)assertSummaryProjection(expected.route.serviceSummaries,priorSummaries,old,priorServices);
  const summaries=serviceSummaries(services),beforeSummary=new Map(priorSummaries.map(r=>[r.id,r]));
  const summaryEdits=summaries.filter(r=>fingerprint(r)!==fingerprint(beforeSummary.get(r.id)));
  const afterSummary=new Set(summaries.map(r=>r.id)),summaryDeletes=priorSummaries.filter(r=>!afterSummary.has(r.id));
  const {bookingSummaries,assertBookingProjection}=await import('./segment-booking-summary.mjs');
  const priorBookings=expected?.route?.bookingSummaries?await loadBookingSummaries(expected,old):[];
  if(expected?.route?.bookingSummaries)assertBookingProjection(expected.route.bookingSummaries,priorBookings,old,priorServices);
  const bookings=bookingSummaries(services),beforeBooking=new Map(priorBookings.map(r=>[r.id,r]));
  const bookingEdits=bookings.filter(r=>fingerprint(r)!==fingerprint(beforeBooking.get(r.id)));
  const afterBooking=new Set(bookings.map(r=>r.id)),bookingDeletes=priorBookings.filter(r=>!afterBooking.has(r.id));
  const derivedChanges=summaryEdits.length+summaryDeletes.length+bookingEdits.length+bookingDeletes.length+2*waypointEdits.length;
  if(derivedChanges>8||new Set(edits.filter(e=>e.kind==='visits').map(e=>e.data.destinationId)).size+derivedChanges>12)throw Error('경로 및 교통·숙박 변경을 나누어 저장하세요.');
  if(serviceEdits.length>8)throw Error('한 번에 서비스 8개까지 저장하세요.');
  if(!next.destinations.length&&!expected?.route)throw Error('여행지를 먼저 선택하세요.');
  if(edits.length+serviceEdits.length+derivedChanges>450||new Set(edits.filter(e=>e.kind==='visits').map(e=>e.data.destinationId)).size>12)
   throw Error('한 번에 변경하는 구간이 많습니다. 여행지 12곳 단위로 나누어 저장하세요.');
  if(expected){
   const rows=schedules;
   if(rows.length&&expected.start!==base.start)throw Error('출발일을 바꾸면 기존 일정의 날짜가 이동합니다. 원래 출발일을 유지하고 일정을 먼저 검토하세요.');
   for(const row of rows){
    if(!row.archived&&row.day>1+(Date.parse(base.end)-Date.parse(base.start))/86400000)throw Error('기간 밖의 기존 일정이 있습니다. 기간을 유지하거나 일정을 먼저 조정하세요.');
    assertLink(row,next,base,{history:row.archived});
   }
  }
  const route=routeIndex(next,(expected?.route?.revision??0)+1);
  if(expected?.route?.cover)route.cover=expected.route.cover;
  if(waypoints.length||expected?.route?.waypoints)route.waypoints=waypoints.map(r=>r.id);
  if(services.length||expected?.route?.services){route.services=services.map(r=>r.id);route.serviceSummaries=summaries.map(r=>r.id);route.bookingSummaries=bookings.map(r=>r.id);}
  return db.runTransaction(f,async tx=>{
   const snap=await tx.get(root),v=snap.data();
   if(expected){
    if(!snap.exists()||v.archived||v.status==='여행완료'||v.groupId!==base.groupId)throw Error('수정할 수 없는 여행입니다.');
    const {id:key,...original}=expected;
    if(key!==t||fingerprint(v)!==fingerprint(original))throw routeConflict();
    if(v.scheduleRevision==null)throw Error('자료관리에서 백업 후 일정 변경 보호를 먼저 활성화하세요.');
   }else if(snap.exists())throw Error('이미 존재하는 여행입니다.');
   const serviceRefs=serviceEdits.map(r=>doc('trips',t,'segmentServices',r.id));
   const serviceSnapshots=await Promise.all(serviceRefs.map(r=>tx.get(r)));
   if(serviceSnapshots.some((s,i)=>s.exists()!==priorServices.some(r=>r.id===serviceEdits[i].id)))throw routeConflict();
   const summaryRefs=[...summaryEdits,...summaryDeletes].map(r=>doc('trips',t,'segmentServiceSummaries',r.id));
   const summarySnapshots=await Promise.all(summaryRefs.map(r=>tx.get(r)));
   if(summarySnapshots.some((s,i)=>s.exists()!==beforeSummary.has([...summaryEdits,...summaryDeletes][i].id)))throw routeConflict();
   const bookingChanges=[...bookingEdits,...bookingDeletes],bookingRefs=bookingChanges.map(r=>doc('trips',t,'segmentBookingSummaries',r.id));
   const bookingSnapshots=await Promise.all(bookingRefs.map(r=>tx.get(r)));
   if(bookingSnapshots.some((s,i)=>s.exists()!==beforeBooking.has(bookingChanges[i].id)))throw routeConflict();
   if((await master()).uid!==user.uid)throw Error('계정 변경');
   const data={...base,route,routeWrite:(v?.routeWrite??0)+1,scheduleRevision:v?.scheduleRevision??0};
   if(expected)tx.update(root,data);else tx.set(root,data);
   for(const {kind,id:key,data:row} of edits)tx.set(doc('trips',t,kind,key),row);
   for(const w of waypointEdits){tx.set(doc('trips',t,'segmentWaypoints',w.id),w.publicData);tx.set(doc('trips',t,'segmentWaypointNotes',w.id),w.note);}
   for(let i=0;i<serviceRefs.length;i++)tx.set(serviceRefs[i],serviceDocument(serviceEdits[i]));
   for(let i=0;i<summaryEdits.length;i++){const {id:key,...row}=summaryEdits[i];tx.set(summaryRefs[i],row);}
   for(let i=0;i<summaryDeletes.length;i++)tx.delete(summaryRefs[summaryEdits.length+i]);
   for(let i=0;i<bookingEdits.length;i++){const {id:key,...row}=bookingEdits[i];tx.set(bookingRefs[i],row);}
   for(let i=0;i<bookingDeletes.length;i++)tx.delete(bookingRefs[bookingEdits.length+i]);
   return t;
  });
 };
 const scheduleMutation=async(t,fn)=>{const r=doc('trips',id(t));return db.runTransaction(f,async tx=>{const v=await editable(tx,r);const result=await fn(tx,v);bump(tx,r,v);return result;});};
 const itineraryContext=v=>({...(v.route?{routeRevision:v.route.revision}:{}),start:v.start,end:v.end,status:v.status,archived:v.archived===true,shareEpoch:v.shareEpoch??0,groupId:v.groupId});
 const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const validGuard=v=>Number.isSafeInteger(v.scheduleRevision)&&v.scheduleRevision>=0&&v.scheduleRevision<Number.MAX_SAFE_INTEGER-1;
 const payloadText=v=>{const s=JSON.stringify(v);if(new TextEncoder().encode(s).length>400000)throw Error('일정 변경 이력 크기 초과');return s;};
 const scopeDay=(v,day)=>{const count=(Date.parse(v.end+'T00:00:00Z')-Date.parse(v.start+'T00:00:00Z'))/86400000+1;if(!Number.isInteger(day)||day<1||day>366||day>count||!Number.isFinite(count))throw Error('여행 일차 확인');};
 const itineraryRows=async(t,day)=>list(db.query(col('trips',id(t),'schedules'),db.where('day','==',day),db.limit(101)));
 const historyRef=(t,k)=>doc('trips',id(t),'itineraryChanges',id(k));
 const readDraftScope=async(t,day)=>{const v=await parent(t);if(!validGuard(v)||v.archived===true||v.status==='여행완료')throw Error('일정 변경 기능을 활성화한 여행만 가능합니다.');scopeDay(v,day);const rows=await itineraryRows(t,day),after=await parent(t);if(v.scheduleRevision!==after.scheduleRevision||!exact(itineraryContext(v),itineraryContext(after)))throw Error('일정이 변경되었습니다. 다시 조회하세요.');if(rows.length>100)throw Error('한 일차 일정 100개 초과');return {tripContext:itineraryContext(v),snapshot:{revision:v.scheduleRevision,day,rows}};};
 // One transaction: compare the revision guarding every schedule write, read exact known rows,
 // then apply minimal patches, advance revision and create an immutable operation receipt.
 const commitPlan=async(t,key,request,{originalKey=null}={})=>{
  await master();const {verifyItineraryChange,prepareItineraryUndo}=await import('./itinerary-commit-contract.mjs');const hr=historyRef(t,key),rr=doc('trips',id(t)),requestJson=payloadText(request);
  const prior=await db.getDocFromServer(hr);
  if(prior.exists()){const h=prior.data();if(h.restoredFrom||h.requestJson!==requestJson)throw Error('이미 사용된 변경 작업 ID');return {operationId:key,revision:h.toRevision,replayed:true};}
  const day=request.day,scanned=await readDraftScope(t,day);
  return db.runTransaction(f,async tx=>{
   const receipt=await tx.get(hr);if(receipt.exists()){const h=receipt.data();if(h.restoredFrom||h.requestJson!==requestJson)throw Error('이미 사용된 변경 작업 ID');return {operationId:key,revision:h.toRevision,replayed:true};}
   const v=await editable(tx,rr);if(!validGuard(v)||v.scheduleRevision!==scanned.snapshot.revision||!exact(itineraryContext(v),scanned.tripContext)||!exact(itineraryContext(v),request.tripContext))throw Error('여행 또는 일정이 변경되었습니다. 다시 조회하세요.');
   scopeDay(v,day);
   const refs=scanned.snapshot.rows.map(r=>doc('trips',id(t),'schedules',id(r.id))),docs=await Promise.all(refs.map(r=>tx.get(r)));
   if(docs.some(d=>!d.exists()))throw Error('일정이 변경되었습니다.');
   const current={revision:v.scheduleRevision,day,rows:docs.map(d=>({...d.data(),id:d.id}))};
   let plan;
   if(originalKey!==null){const o=await tx.get(historyRef(t,originalKey));if(!o.exists()||o.data().restoredFrom||o.data().kind!=='apply')throw Error('원본 변경 이력 없음');const original=JSON.parse(o.data().planJson);if(o.data().toRevision!==current.revision)throw Error('이후 일정이 변경되어 되돌릴 수 없습니다.');plan=prepareItineraryUndo(original,current);}
   else plan=verifyItineraryChange(request.draft,current);
   if(plan.patches.length>8)throw Error('한 번에 변경할 수 있는 일정은 8개입니다. 범위를 줄이세요.');
   const planJson=payloadText(plan),history={kind:originalKey===null?'apply':'undo',day,fromRevision:v.scheduleRevision,toRevision:v.scheduleRevision+1,requestJson,planJson,originalId:originalKey??''};
   if(new TextEncoder().encode(requestJson+planJson).length>800000)throw Error('일정 변경 이력 크기 초과');
   for(const x of plan.patches)tx.update(doc('trips',id(t),'schedules',id(x.id)),x.fields);
   bump(tx,rr,v);tx.set(hr,history);return {operationId:key,revision:history.toRevision,replayed:false};
  });
 };
 return {
  // Isolated APIs; not wired to UI before backup/restore and release approval.
  async getItinerarySnapshot(t,day){await master();return readDraftScope(t,day);},
  async applyItineraryChange(t,key,{tripContext,draft}){return commitPlan(t,key,{kind:'apply',day:draft.before.day,tripContext,draft});},
  async undoItineraryChange(t,key,originalId,tripContext,day){id(originalId);if(key===originalId)throw Error('새 되돌리기 작업 ID 필요');return commitPlan(t,key,{kind:'undo',day,tripContext,originalId},{originalKey:originalId});},
  async listItineraryChanges(t,{before=null}={}){await master();const parts=[db.orderBy('toRevision','desc'),db.orderBy(db.documentId(),'desc')];if(before){if(!Number.isSafeInteger(before.toRevision)||before.toRevision<1)throw Error('이력 범위 확인');parts.push(db.startAfter(before.toRevision,id(before.id)));}return list(db.query(col('trips',id(t),'itineraryChanges'),...parts,db.limit(30)));},
  // Isolated opt-in activation; no UI calls this yet.
  async activateScheduleGuard(t,{expectedRoot=null,active=()=>true}={}){const user=await master();const r=doc('trips',id(t));const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));return db.runTransaction(f,async tx=>{if(!active()||(await master()).uid!==user.uid)throw Error('현재 이용 범위 확인');const v=await editable(tx,r);if(Object.hasOwn(v,'scheduleRevision')){if(!validGuard(v))throw Error('일정 변경번호 확인');return v.scheduleRevision;}if(expectedRoot&&canonical(v)!==canonical(expectedRoot))throw Error('백업 이후 여행 정보가 변경되었습니다. 다시 백업하세요.');if(!active())throw Error('현재 이용 범위 확인');tx.update(r,{scheduleRevision:0});return 0;});},
  watchCore(t,baseline,onChange,onError){return watchTripCore({db,f,t:id(t),baseline,onChange,onError});},
  async setCompleted(t,complete){await master();const r=doc('trips',id(t));await db.runTransaction(f,async tx=>{const s=await tx.get(r);if(!s.exists()||s.data().archived===true)throw Error('활성 여행 없음');const old=s.data().status;if(complete){if(old==='여행완료')return;tx.update(r,{...versionPatch(s.data()),status:'여행완료'});}else{if(old!=='여행완료')throw Error('완료된 여행만 재개방할 수 있습니다.');tx.update(r,{...versionPatch(s.data()),status:'완료 대기중'});}});},
  async archiveTrip(t,archived){await master();const r=doc('trips',id(t));await db.runTransaction(f,async tx=>{const s=await tx.get(r);if(!s.exists())throw Error('여행 없음');const v=s.data(),next=archived===true;if((v.archived===true)===next)return;tx.update(r,{...versionPatch(v),archived:next,shareEpoch:(v.shareEpoch??0)+(next?1:0)});});},
  async archiveRecord(t,k,kind,archived,expected){await master();if(!['schedules','expenses'].includes(kind))throw Error('자료 유형 확인');if(kind==='schedules'){const r=doc('trips',id(t),kind,id(k));await scheduleMutation(t,async(tx,v)=>{requireFresh(v,expected);const s=await tx.get(r);if(!s.exists())throw Error('일정 없음');if(archived===true)requireMovable(s.data());tx.update(r,{archived:archived===true});});return;}const trip=await parent(t);if(trip.archived===true)throw Error('여행을 먼저 복구하세요.');const ref=doc('trips',id(t),kind,id(k));await db.runTransaction(f,async tx=>{
   const tr=await editable(tx,doc('trips',t)),old=await tx.get(ref);
   requireFresh(tr,expected);if(!old.exists())throw Error('지출 없음');
   tx.update(ref,{archived:archived===true,...(tr.route?{recordRevision:(old.data().recordRevision??0)+1,routeRevision:tr.route.revision}:{})});
  });},
  async listTrips(){const u=await session(),c=col('trips');if(u.role==='master')return list(c);const rows=await Promise.all(memberGroups(u).map(g=>list(db.query(c,db.where('groupId','==',id(g))))));return [...new Map(rows.flat().map(t=>[t.id,t])).values()];},
  async getTripAccess(t){return parent(t);},
  getRoute:loadRoute,
  getSegmentServices:loadServices,
  async getWaypointEditor(trip,plan){await master();const schedules=await list(col('trips',id(trip.id),'schedules'));requireFresh(await parent(trip.id),trip);return {rows:await loadWaypoints(trip,plan,schedules,true),schedules};},
  getSegmentServiceSummaries:loadSummaries,
  async setRouteCover(expected,cover){
   await master();const t=id(expected.id),root=doc('trips',t);
   await db.runTransaction(f,async tx=>{
    const trip=await editable(tx,root);requireFresh(trip,expected);
    if(!trip.route)throw Error('여행지 등록 필요');
    const route={...trip.route,revision:trip.route.revision+1};
    if(cover){
     const {scheduleId,slot}=cover;
     if(!/^[1-5]$/.test(slot)||!(await tx.get(doc('trips',t,'schedules',id(scheduleId),'photos',slot))).exists())throw Error('사진을 다시 확인하세요.');
     route.cover={scheduleId,slot};
    }else delete route.cover;
    tx.update(root,{route,...versionPatch(trip)});
   });
  },
  async getOfflineTrip(t){const trip=await parent(t),plan=trip.route?await loadRoute(trip):null;return {trip,...(plan?{plan,...(trip.route.serviceSummaries?{serviceSummaries:summaryViews(await loadSummaries(trip,plan),plan)}:{})}:{}),schedules:await list(col('trips',t,'schedules'))};},
  async getTrip(t){const trip=await parent(t);const [schedules,expenses,plan]=await Promise.all([list(col('trips',t,'schedules')),list(col('trips',t,'expenses')),trip.route?loadRoute(trip):null]);return {trip,schedules,expenses,...(plan?{plan,...(trip.route.waypoints?{waypoints:await loadWaypoints(trip,plan,schedules)}:{}),...(trip.route.serviceSummaries?{serviceSummaries:summaryViews(await loadSummaries(trip,plan),plan)}:{}),...(trip.route.bookingSummaries?{bookingSummaries:(await import('./segment-booking-summary.mjs')).bookingViews(await loadBookingSummaries(trip,plan),plan)}:{})}:{})};},
  async createTrip(input){await master();const t=randomId();if(input.plan?.destinations.length)return persistRoute(t,input,null);if(input.services?.length||input.waypoints?.length)throw Error('방문 구간 필요');await create(doc('trips',t),{...tripData(input),scheduleRevision:0});return t;},
  async updateTrip(t,input,expected){await master();
   if(expected?.route||input.plan?.destinations.length){
    if(!expected)throw routeConflict();
    return persistRoute(t,input,expected);
   }
   if(input.services?.length||input.waypoints?.length)throw Error('방문 구간 필요');
   const old=await parent(t),d=tripData(input);if(old.route)throw routeConflict();if(old.groupId!==d.groupId)throw Error('그룹 이동은 별도 절차 필요');const ref=doc('trips',t);await db.runTransaction(f,async tx=>{
    const v=await editable(tx,ref);if(v.route||fingerprint({...v,id:t})!==fingerprint(expected??old))throw routeConflict();tx.update(ref,d);
   });},
  async setScheduleDone(t,s,done,expected){await master();const r=doc('trips',id(t),'schedules',id(s));await scheduleMutation(t,async(tx,v)=>{requireFresh(v,expected);const old=await tx.get(r);if(!old.exists()||old.data().archived===true)throw Error('활성 일정 없음');tx.update(r,{done:done===true});});},
  async replaceWithAlternative(t,s,index,expected,baseline){await master();const old=doc('trips',id(t),'schedules',id(s)),nextId=randomId(),next=doc('trips',t,'schedules',nextId);await scheduleMutation(t,async(tx,v)=>{requireFresh(v,baseline);const [a,b]=await Promise.all([tx.get(old),tx.get(next)]);if(!a.exists()||b.exists())throw Error('일정 상태 또는 신규 ID 확인');const source=a.data();requireMovable(source);if(!source.alternatives?.[index]||JSON.stringify(alternativeData(source.alternatives[index]))!==JSON.stringify(alternativeData(expected)))throw Error('대안 장소가 변경되었습니다. 다시 조회하세요.');const data=replacementData(source,index);tx.set(next,data);tx.update(old,{archived:true});});return nextId;},
  async syncStaySchedules(t,stayId,expected){
   await master();const trip=await parent(t);requireFresh(trip,expected);
   const plan=await loadRoute(trip),services=await loadServices(trip,plan),stay=services.find(r=>r.id===stayId);
   const {stayScheduleChanges}=await import('./segment-stay-link.mjs');
   const schedules=await list(col('trips',id(t),'schedules'));requireFresh(await parent(t),trip);
   const changes=stayScheduleChanges(stay,plan,trip,schedules);
   if(!changes.length)return 0;
   return scheduleMutation(t,async(tx,v)=>{
    requireFresh(v,trip);
    const refs=changes.map(c=>doc('trips',t,'schedules',id(c.id)));
    const snapshots=await Promise.all(refs.map(r=>tx.get(r)));
    for(let i=0;i<changes.length;i++){
     const c=changes[i],s=snapshots[i],prior=schedules.find(r=>r.id===c.id);
     if(s.exists()!==!!prior||prior&&fingerprint({...s.data(),id:c.id})!==fingerprint(prior))throw routeConflict();
    }
    for(let i=0;i<changes.length;i++){const c=changes[i];if(c.create){const row=scheduleData(c.create);scopeDay(v,row.day);tx.set(refs[i],row);}else{scopeDay(v,c.patch.day);tx.update(refs[i],c.patch);}}
    return changes.length;
   });
  },
  async syncStayFromSchedules(t,stayId,expected){
   await master();const trip=await parent(t);requireFresh(trip,expected);
   const plan=await loadRoute(trip),services=await loadServices(trip,plan),stay=services.find(r=>r.id===stayId);
   const {stayFromSchedules}=await import('./segment-stay-link.mjs');
   const schedules=await list(col('trips',id(t),'schedules'));requireFresh(await parent(t),trip);
   const updated=stayFromSchedules(stay,plan,trip,schedules);
   if(fingerprint(stay)===fingerprint(updated))return 0;
   await persistRoute(t,{...trip,plan,services:services.map(r=>r.id===stayId?updated:r)},trip);
   return 1;
  },
  async saveLodgingSchedules(t,input,options,operationId,expected){await master();const {lodgingPlan}=await import('./lodging-plan.mjs');const op=id(operationId),root=doc('trips',id(t));const rows=lodgingPlan(input,options).map(scheduleData);const keys=rows.map((_,i)=>id('lodging-'+op+'-'+i));const refs=keys.map(k=>doc('trips',t,'schedules',k));const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;return db.runTransaction(f,async tx=>{const v=await editable(tx,root);requireFresh(v,expected);for(const row of rows)scopeDay(v,row.day);const existing=await Promise.all(refs.map(r=>tx.get(r)));if(existing.some(r=>r.exists())){if(existing.every((r,i)=>r.exists()&&exact(canonical(r.data()),canonical(rows[i]))))return keys;throw Error('숙박 일정 저장 결과가 다릅니다. 새로고침 후 확인하세요.');}for(let i=0;i<refs.length;i++)tx.set(refs[i],rows[i]);bump(tx,root,v);return keys;});},
  async saveSchedule(t,input,s=null,expected){await master();const d=scheduleData(input),key=s?id(s):id(randomId()),r=doc('trips',id(t),'schedules',key);await scheduleMutation(t,async(tx,v)=>{requireFresh(v,expected);if(v.route)scopeDay(v,d.day);const old=await tx.get(r);if(s){if(!old.exists()||old.data().archived===true)throw Error('활성 일정 없음');if(old.data().done===true&&(d.day!==old.data().day||d.time!==(old.data().time??'')||!d.done))throw Error('방문 완료를 먼저 해제하세요.');
    if(old.data().timeFixed===true&&(d.day!==old.data().day||d.time!==old.data().time))throw Error('시간 고정을 먼저 해제하여 저장하세요.');tx.update(r,d);}else{if(old.exists())throw Error('중복 ID');tx.set(r,d);}});return key;},
  async getSegmentExpenseLinks(t,expected){
   await master();const trip=await parent(t);requireFresh(trip,expected);
   const plan=await loadRoute(trip),services=await loadServices(trip,plan);
   const [links,expenses]=await Promise.all([list(col('trips',id(t),'segmentExpenseLinks')),list(col('trips',t,'expenses'))]);
   requireFresh(await parent(t),trip);
   const {expenseLinkView}=await import('./segment-expense-links.mjs');
   return expenseLinkView(links,services,expenses);
  },
  async linkSegmentExpense(t,serviceId,expenseId,expected){
   await master();const trip=await parent(t);requireFresh(trip,expected);
   const plan=await loadRoute(trip),services=await loadServices(trip,plan);
   const {expenseTarget,expenseLinkDocument}=await import('./segment-expense-links.mjs');
   const target=expenseTarget(services,serviceId),data=expenseLinkDocument(target),key=id(expenseId);if(!trip.route.bookingSummaries)throw Error('최신 여행 저장 후 지출을 연결하세요.');
   const root=doc('trips',id(t)),ref=doc('trips',t,'segmentExpenseLinks',key),er=doc('trips',t,'expenses',key);
   return db.runTransaction(f,async tx=>{
    const current=await editable(tx,root);requireFresh(current,trip);
    const [old,expense,closure]=await Promise.all([tx.get(ref),tx.get(er),tx.get(doc('trips',t,'accounting','closure'))]);
    if(closure.exists())throw Error('정산 확인 또는 확정 중에는 연결을 변경할 수 없습니다.');
    if(!expense.exists()||expense.data().archived)throw Error('활성 실제 지출 확인');
    if(old.exists()){if(fingerprint(old.data())===fingerprint(data))return key;throw Error('이미 다른 예약·서비스에 연결된 지출입니다. 기존 연결을 확인하세요.');}
    if(expense.data().visitId&&expense.data().visitId!==target.segmentId)throw Error('지출의 방문 구간이 다릅니다.');
    tx.set(ref,data);return key;
   });
  },
  async unlinkSegmentExpense(t,expenseId,serviceId,expected){
   await master();const key=id(expenseId),ref=doc('trips',id(t),'segmentExpenseLinks',key);
   return db.runTransaction(f,async tx=>{
    const current=await editable(tx,doc('trips',t));requireFresh(current,expected);
    const [old,closure]=await Promise.all([tx.get(ref),tx.get(doc('trips',t,'accounting','closure'))]);
    if(closure.exists())throw Error('정산 확인 또는 확정 중에는 연결을 변경할 수 없습니다.');
    if(!old.exists()||old.data().serviceId!==serviceId)throw Error('연결이 변경되었습니다.');
    tx.delete(ref);return key;
   });
  },
  async saveSegmentExpense(t,serviceId,input,operationId,expected){
   await master();const trip=await parent(t);requireFresh(trip,expected);
   const plan=await loadRoute(trip),services=await loadServices(trip,plan);
   const {expenseTarget,expenseLinkDocument}=await import('./segment-expense-links.mjs');
   const target=expenseTarget(services,serviceId),data=expenseLinkDocument(target),visit=plan.visits.find(v=>v.id===target.segmentId&&!v.archived);
   if(!visit||!trip.route.bookingSummaries)throw Error('최신 여행 저장 후 실제 지출을 연결하세요.');
   const key=id(operationId),root=doc('trips',id(t)),ref=doc('trips',t,'segmentExpenseLinks',key),er=doc('trips',t,'expenses',key);
   const d=expenseData({...input,routeRevision:trip.route.revision,recordRevision:1,destinationId:visit.destinationId,visitId:visit.id},'master');
   if(d.amount<=0)throw Error('실제 결제 금액을 입력하세요.');
   if(d.fx?.history.length)throw Error('신규 결제의 환율 변경 이력 확인');
   // Explicit stable operation ID prevents duplicate creation on retries. No reservation amount is copied.
   return db.runTransaction(f,async tx=>{
    const current=await editable(tx,root);requireFresh(current,trip);
    const [old,expense,closure]=await Promise.all([tx.get(ref),tx.get(er),tx.get(doc('trips',t,'accounting','closure'))]);
    if(old.exists()||expense.exists()){
     if(old.exists()&&expense.exists()&&fingerprint(old.data())===fingerprint(data)&&sameExpense(expense.data(),d))return key;
     throw Error('이미 사용된 결제 작업 ID입니다. 새로고침 후 확인하세요.');
    }
    if(closure.exists())throw Error('정산 확인 또는 확정 중에는 실제 지출을 등록할 수 없습니다.');
    if(d.scheduleId){const sc=await tx.get(doc('trips',t,'schedules',d.scheduleId));if(!sc.exists()||sc.data().archived||sc.data().visitId!==visit.id||sc.data().destinationId!==visit.destinationId)throw Error('연결 일정과 방문 구간을 확인하세요.');}
    tx.set(er,d);tx.set(ref,data);return key;
   });
  },
  // Stable-ID create for the offline outbox; existing online saveExpense is unchanged.
  async syncNewExpense(t,input,operationId,expectedUid,{verifyOnly=false,active=()=>true}={}){
   const u=await session();
   if(!expectedUid||u.uid!==expectedUid||!['master','member'].includes(u.role))throw syncError('현재 로그인 사용자가 다릅니다.','permission-denied');
   const tripRef=doc('trips',id(t)),r=doc('trips',t,'expenses',id(operationId));
   const author=u.role==='master'?'master':u.memberId,d=expenseData(input,author);
   if(verifyOnly){
    // Server reads only; a missing document does not prove a prior request will never commit.
    const trip=await db.getDocFromServer(tripRef);
    if(!trip.exists()||trip.data().archived===true)throw syncError('여행 권한 확인 필요','permission-denied');
    const old=await db.getDocFromServer(r);
    if(!old.exists())return {status:'missing',recordId:r.id};
    if(!sameExpense(old.data(),d))throw syncError('기존 작업 ID의 서버 자료가 다릅니다.','conflict');
    return {status:'confirmed',recordId:r.id};
   }
   if(!active())throw syncError('현재 이용 범위가 변경되었습니다.','unavailable');
   await db.runTransaction(f,async tx=>{
    if(!active())throw syncError('현재 이용 범위가 변경되었습니다.','unavailable');
    const trip=await tx.get(tripRef),old=await tx.get(r);
    if(!trip.exists()||trip.data().archived===true)throw syncError('여행 권한 확인 필요','permission-denied');
    if(old.exists()){
     if(!sameExpense(old.data(),d))throw syncError('기존 작업 ID의 서버 자료가 다릅니다.','conflict');
     return; // previous commit already present; never overwrite or create another ID
    }
    if((trip.data().route?.revision??null)!==(d.routeRevision??null))throw syncError('경로가 바뀌었습니다. 기기 기록을 보존하고 연결 일정을 확인하세요.','conflict');
    // The same transaction observes the closure before any write; Rules also guard legacy expense writes.
    // Existing identical receipts above remain confirmable even during a freeze.
    const closure=await tx.get(doc('trips',t,'accounting','closure'));
    if(closure.exists())throw syncError('정산 확인 또는 확정 중입니다. 기기에 보관하고 재개방 후 전송하세요.','settlement-hold');
    if(trip.data().status==='여행완료')throw syncError('완료된 여행은 수정할 수 없습니다.','failed-precondition');
    if(u.role!=='master'&&!d.scheduleId)throw syncError('본인 연결 일정 지출만 입력 가능','permission-denied');
    if(d.scheduleId){
     const s=await tx.get(doc('trips',t,'schedules',d.scheduleId));
     if(!s.exists()||s.data().archived===true)throw syncError('연결 일정이 변경되었습니다.','conflict');
     if(trip.data().route&&((s.data().destinationId??null)!==(d.destinationId??null)||(s.data().visitId??null)!==(d.visitId??null)))throw syncError('연결 여행지가 변경되었습니다.','conflict');
     if(u.role!=='master'&&(s.data().budget<1||s.data().budgetCategory!==d.cat))throw syncError('연결 일정의 예산 또는 분류가 변경되었습니다.','conflict');
    }
    if(!active())throw syncError('현재 이용 범위가 변경되었습니다.','unavailable');
    tx.set(r,d);
   });
   // Transaction resolved; explicit server read verifies the same record, not a cached copy.
   let saved;try{saved=await db.getDocFromServer(r);}catch{throw syncError('서버 저장 결과를 확인할 수 없습니다.','unavailable');}
   if(!saved.exists())throw syncError('서버 저장 결과를 확인할 수 없습니다.','unavailable');
   if(!sameExpense(saved.data(),d))throw syncError('서버 자료가 변경되었습니다.','conflict');
   return {status:'confirmed',recordId:r.id};
  },
  async saveExpense(t,input,e=null){const u=await session();await parent(t);const r=doc('trips',t,'expenses',e?id(e):randomId());await db.runTransaction(f,async tx=>{
   const current=await editable(tx,doc('trips',id(t)));
   const old=e?(await tx.get(r)):null;if(e&&!old.exists())throw Error('지출 없음');
   if((current.route?.revision??null)!==(input.routeRevision??null))throw routeConflict();
   if(current.route&&input.recordRevision!==(old?.data()?.recordRevision??0)+1)throw routeConflict();
   const author=e?old.data().authorMemberId:(u.role==='master'?'master':u.memberId);const prior=e?old.data().fx:null;const candidate=Object.hasOwn(input,'fx')?input.fx:prior;const d=expenseData(candidate?{...input,fx:candidate}:input,author);if(prior&&!sameFx(d.fx,reviseFx(prior,d.fx.payment)))throw Error('외화 변경 이력이 달라졌습니다. 다시 조회하세요.');if(!prior&&d.fx&&d.fx.history.length)throw Error('신규 외화 기록에는 변경 이력이 없어야 합니다.');
   if(u.role!=='master'){
    if(author!==u.memberId||!d.scheduleId||(e&&old.data().scheduleId!==d.scheduleId))throw Error('본인 연결 일정 지출만 입력 가능');
    const s=await tx.get(doc('trips',t,'schedules',d.scheduleId));if(!s.exists()||s.data().budget<1||s.data().budgetCategory!==d.cat)throw Error('예산 1원 이상 기존 연결 일정의 분류만 허용');
   }else if(d.scheduleId&&!(await tx.get(doc('trips',t,'schedules',d.scheduleId))).exists())throw Error('연결 일정 없음');
   if(e)tx.update(r,d);else tx.set(r,d);
  });return r.id;}
 };
}

