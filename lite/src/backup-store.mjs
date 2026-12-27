import {readWaypoints} from './segment-waypoints.mjs';
import {validateExpenseLinks} from './segment-expense-links.mjs';
import {assertBookingProjection} from './segment-booking-summary.mjs';
import {assertSummaryProjection} from './segment-service-summary.mjs';
import {readServiceDocuments} from './segment-service-records.mjs';
import {currencies} from './route-plan.mjs';
import {archivePlan} from './route-plan.mjs';
import {GROUP_ARCHIVE_COLLECTIONS,isGroupArchivePath,isClosureArchivePath,inspectGroupArchive,verifyArchivedClosure} from './group-archive.mjs';
// Master-only travel archive; schema 2 adds master's own checklist and non-live guest order history. Other members' private data and credentials stay excluded.
// Read-only, sequential, bounded. No writes, no inferred ownership, no atomic snapshot claim.
export const MAX_DOCS=2000,MAX_BYTES=32*1024*1024;
const id=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(x);
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
// Compare server snapshots without depending on Firestore map field order.
const ordered=v=>Array.isArray(v)?v.map(ordered):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const signature=v=>JSON.stringify(ordered(JSON.parse(JSON.stringify(v))));
const documentSignature=s=>signature(s.exists()?s.data():null);
const collectionSignature=s=>signature(s.docs.map(r=>[r.id,r.data()]).sort((a,b)=>a[0].localeCompare(b[0])));
// Schema 5 carries guarded itinerary history independently of the old accounting archive version.
export function itineraryHistoryData(d){
 const keys=['kind','day','fromRevision','toRevision','requestJson','planJson','originalId'],allowed=[...keys,'restoredFrom'];
 if(!plain(d)||keys.some(k=>!Object.hasOwn(d,k))||Object.keys(d).some(k=>!allowed.includes(k))||!['apply','undo'].includes(d.kind)||!Number.isInteger(d.day)||d.day<1||d.day>366||!Number.isSafeInteger(d.fromRevision)||d.fromRevision<0||!Number.isSafeInteger(d.toRevision)||d.toRevision!==d.fromRevision+1||typeof d.requestJson!=='string'||typeof d.planJson!=='string'||new TextEncoder().encode(d.requestJson).length>400000||new TextEncoder().encode(d.planJson).length>400000||(d.kind==='apply'?d.originalId!=='':!id(d.originalId))||(Object.hasOwn(d,'restoredFrom')&&!id(d.restoredFrom)))throw Error('일정 변경 이력 형식 확인');
 let request,plan;try{request=JSON.parse(d.requestJson);plan=JSON.parse(d.planJson);}catch{throw Error('일정 변경 이력 자료 확인');}
 if(request?.kind!==d.kind||request.day!==d.day||plan?.kind!==(d.kind==='apply'?'itinerary-change-preview':'itinerary-undo-preview')||plan?.before?.day!==d.day||plan?.after?.day!==d.day||plan?.before?.revision!==d.fromRevision||plan?.after?.revision!==d.toRevision||!Array.isArray(plan.patches)||!plan.patches.length||plan.patches.length>8||!Array.isArray(plan.before.rows)||!Array.isArray(plan.after.rows)||(d.kind==='apply'&&signature(request.draft)!==signature(plan))||(d.kind==='undo'&&request.originalId!==d.originalId))throw Error('일정 변경 이력 연결 확인');
 return {...d};
}
export const archiveRouteSchema=v=>v.schema===11?v.routeSchema:v.schema;
export const archiveBaseSchema=v=>v.schema>=5?v.baseSchema:v.schema;
export function validateArchive(v){
 if(!plain(v)||v.format!=='tripoh-travel-archive'||![1,2,3,4,5,6,7,8,9,10,11].includes(v.schema)||!id(v.tripId)||!Array.isArray(v.records)||v.records.length>MAX_DOCS)throw Error('여행 백업 형식 확인');
 const routeSchema=archiveRouteSchema(v);if(v.schema===11&&![6,7,8,9,10].includes(routeSchema))throw Error('경유지 백업 기반 형식 확인');
 const base=archiveBaseSchema(v);if(v.schema>=5&&![2,3,4].includes(base))throw Error('일정 이력 백업 기반 형식 확인');const paths=new Set();let root=0;
 for(const r of v.records){if(!plain(r)||!Array.isArray(r.path)||r.path.some(x=>!id(x))||r.path[0]!=='trips'||r.path[1]!==v.tripId||!plain(r.data))throw Error('여행 경로/자료 확인');const p=r.path;const extended=base>=2&&(p.length===4&&['guestHistory','guideNotes'].includes(p[2])||p.length===6&&p[2]==='personalChecks'&&p[3]==='master'&&p[4]==='items'||p.length===8&&p[2]==='menus'&&p[4]==='items'&&p[6]==='guestOrders');const itinerary=v.schema>=5&&p.length===4&&p[2]==='itineraryChanges';if(itinerary)itineraryHistoryData(r.data);const valid=p.length===4&&p[2]==='covers'&&p[3]==='primary'||v.schema===11&&p.length===4&&['segmentWaypoints','segmentWaypointNotes'].includes(p[2])||v.schema>=6&&p.length===4&&['destinations','visits'].includes(p[2])||routeSchema>=7&&p.length===4&&p[2]==='segmentServices'||routeSchema>=8&&p.length===4&&p[2]==='segmentServiceSummaries'||routeSchema>=9&&p.length===4&&p[2]==='segmentBookingSummaries'||routeSchema===10&&p.length===4&&p[2]==='segmentExpenseLinks'||extended||itinerary||base>=3&&isGroupArchivePath(p)||base===4&&isClosureArchivePath(p)||p.length===2||p.length===4&&['schedules','expenses','notices','checklists','cars','menus'].includes(p[2])||p.length===6&&((p[2]==='schedules'&&p[4]==='photos'&&/^[1-5]$/.test(p[5]))||(p[2]==='expenses'&&p[4]==='receipts'&&/^[1-3]$/.test(p[5]))||(p[2]==='menus'&&p[4]==='items'))||p.length===8&&p[2]==='menus'&&p[4]==='items'&&p[6]==='orders';
  if(!valid)throw Error('허용되지 않은 백업 경로');const key=p.join('/');if(paths.has(key))throw Error('중복 백업 경로');paths.add(key);if(p.length===2)root++;
 }
 if(root!==1)throw Error('여행 원본 문서 없음');
 for(const r of v.records)if(r.path.length>2&&r.path[2]!=='personalChecks'&&!paths.has(r.path.slice(0,-2).join('/')))throw Error('상위 기록 누락');
 const rootData=v.records.find(r=>r.path.length===2).data,guarded=Object.hasOwn(rootData,'scheduleRevision'),hist=v.records.filter(r=>r.path.length===4&&r.path[2]==='itineraryChanges');if(guarded&&(!Number.isSafeInteger(rootData.scheduleRevision)||rootData.scheduleRevision<0))throw Error('일정 변경번호 확인');if(v.schema<5&&guarded)throw Error('일정 이력 포함 신규 백업이 필요합니다.');if(v.schema>=5&&!guarded&&!hist.length)throw Error('일정 이력 백업 대상 없음');for(const h of hist){if(!h.data.restoredFrom&&(!guarded||h.data.toRevision>rootData.scheduleRevision))throw Error('일정 이력 변경번호 확인');if(h.data.kind==='undo'){const original=hist.find(x=>x.path[3]===h.data.originalId);if(!original||original.data.kind!=='apply'||original.data.toRevision!==h.data.fromRevision||((original.data.restoredFrom??'')!==(h.data.restoredFrom??'')))throw Error('되돌리기 원본 이력 누락');}}const group=base>=3?inspectGroupArchive(v.records):null;if(base===4&&!group?.closure)throw Error('확정 이력 누락');if(base>=3&&!group)throw Error('공동정산 백업 설정 누락');
 if(Boolean(rootData.route)!==(v.schema>=6))throw Error('경로를 포함한 Schema 6 백업이 필요합니다.');
 if(v.schema>=6){
  if(!guarded||!Number.isSafeInteger(v.recordCount)||v.recordCount!==v.records.length)throw Error('복수 여행지 백업 누락');
  const plan=archivePlan(v.records);
  if(Object.hasOwn(rootData.route,'waypoints')!==(v.schema===11))throw Error('경유지 백업 형식 확인');
  if(Boolean(rootData.route.services)!==(routeSchema>=7)||Boolean(rootData.route.serviceSummaries)!==(routeSchema>=8)||Boolean(rootData.route.bookingSummaries)!==(routeSchema>=9))throw Error('서비스 및 요약 백업 형식 확인');
  const serviceRows=k=>v.records.filter(r=>r.path.length===4&&r.path[2]===k).map(r=>{if(Object.hasOwn(r.data,'id'))throw Error('서비스 원본 ID 중복');return {...r.data,id:r.path[3]};});
  if(v.schema===11)readWaypoints(rootData.route.waypoints,serviceRows('segmentWaypoints'),serviceRows('segmentWaypointNotes'),plan,rootData,serviceRows('schedules'));
  if(routeSchema>=7){
   const services=readServiceDocuments(rootData.route.services,serviceRows('segmentServices'),plan,rootData,currencies);
   if(routeSchema>=8)assertSummaryProjection(rootData.route.serviceSummaries,serviceRows('segmentServiceSummaries'),plan,services);
   if(routeSchema>=9)assertBookingProjection(rootData.route.bookingSummaries,serviceRows('segmentBookingSummaries'),plan,services);
   if(routeSchema===10){const links=serviceRows('segmentExpenseLinks');if(!links.length||v.linkCount!==links.length)throw Error('실제 지출 연결 백업 누락');validateExpenseLinks(links,services,serviceRows('expenses'));}

  }
 }
 if(new TextEncoder().encode(JSON.stringify(v)).length>MAX_BYTES)throw Error('백업 용량 제한 초과');
 return {records:v.records.length,tripId:v.tripId,restorable:false,...(v.schema>=5?{itineraryHistory:hist.length,guarded,restoreMode:'새 여행으로 이력 보존 복원 · 이전 여행 되돌리기 제외'}:{}),...(group?{group,...(v.schema>=5?{}:{restoreMode:'새 여행으로 전체 단계별 복원만 지원'})}:{}),counts:Object.fromEntries([...new Set(v.records.map(r=>r.path.at(-2)))].map(k=>[k,v.records.filter(r=>r.path.at(-2)===k).length]))};
}
export function createBackupStore({db,f,session}){
 return {async exportTrip(t,{active=()=>true,full=false}={}){
  if(!id(t))throw Error('여행 선택 필요');const u=await session();if(u.role!=='master')throw Error('마스터만 가능');
  const records=[];let bytes=0;const ensure=()=>{if(!active())throw Error('백업 작업이 취소되었습니다.');};
  function add(path,data){ensure();const r={path,data:JSON.parse(JSON.stringify(data))};bytes+=new TextEncoder().encode(JSON.stringify(r)).length;if(records.length>=MAX_DOCS||bytes>MAX_BYTES-4096)throw Error('백업 최대 용량 또는 문서 수 초과. 일부 자료만 저장하지 않습니다.');records.push(r);}
  async function list(path,observe){ensure();const snap=await db.getDocsFromServer(db.collection(f,...path));ensure();if(observe)observe(snap);for(const row of snap.docs)add([...path,row.id],row.data());return snap.docs.map(x=>x.id);}
  const path=['trips',t];
  // Full archives must not silently cross a group activation or closure boundary.
  // These checks do not make sequential reads an atomic snapshot.
  const readConfig=()=>db.getDocFromServer(db.doc(f,...path,'accounting','settings'));
  const readClosure=()=>db.getDocFromServer(db.doc(f,...path,'accounting','closure'));
  const readHistory=()=>db.getDocsFromServer(db.collection(f,...path,'accountingClosureHistory'));
  const cfg=full?await readConfig():null;ensure();
  const cfgSignature=full?documentSignature(cfg):null;
  const locked=full&&cfg.exists()&&cfg.data().locked===true;
  const closure=locked?await readClosure():null,history=locked?await readHistory():null;ensure();
  if(closure?.exists()&&closure.data().state!=='closed')throw Error('정산 확인 중에는 백업할 수 없습니다. 확인을 완료하거나 취소하세요.');
  const closureSignature=locked?documentSignature(closure):null,historySignature=locked?collectionSignature(history):null;
  const rootRef=db.doc(f,...path),root=await db.getDocFromServer(rootRef);if(!root.exists())throw Error('여행 없음');const guarded=Object.hasOwn(root.data(),'scheduleRevision');const rootSignature=documentSignature(root);add(path,root.data());const beganAt=new Date().toISOString();await list([...path,'covers']);const itineraryIds=await list([...path,'itineraryChanges']);const itineraryIncluded=guarded||itineraryIds.length>0;if(itineraryIncluded&&!full)throw Error('일정 변경 이력이 있는 여행은 전체 백업을 사용하세요.');
  let linkCount=0,linkSignature=null;
  if(root.data().route){
   if(!full)throw Error('복수 여행지 전체 백업 필요');
   for(const k of ['destinations','visits'])await list([...path,k]);
   if(root.data().route.waypoints)for(const k of ['segmentWaypoints','segmentWaypointNotes'])await list([...path,k]);
   if(root.data().route.services)await list([...path,'segmentServices']);
   if(root.data().route.serviceSummaries)await list([...path,'segmentServiceSummaries']);
   if(root.data().route.bookingSummaries){
    await list([...path,'segmentBookingSummaries']);
    const links=await db.getDocsFromServer(db.collection(f,...path,'segmentExpenseLinks'));linkSignature=collectionSignature(links);linkCount=links.docs.length;
    for(const row of links.docs)add([...path,'segmentExpenseLinks',row.id],row.data());
   }
  }
  let expenseSignature=null;
  const ss=await list([...path,'schedules']),es=await list([...path,'expenses'],full?snap=>{expenseSignature=collectionSignature(snap);}:null);for(const k of ['notices','checklists','cars'])await list([...path,k]);
  const menus=await list([...path,'menus']);const itemIds=new Map();
  for(const s of ss)await list([...path,'schedules',s,'photos']);
  for(const e of es)await list([...path,'expenses',e,'receipts']);
  for(const m of menus){const items=await list([...path,'menus',m,'items']);itemIds.set(m,new Set(items));for(const i of items){await list([...path,'menus',m,'items',i,'orders']);if(full)await list([...path,'menus',m,'items',i,'guestOrders']);}}
  let groupIncluded=false,closureIncluded=false;
  if(full){await list([...path,'guideNotes']);await list([...path,'personalChecks','master','items']);await list([...path,'guestHistory']);
   if(cfg.exists()){add([...path,'accounting','settings'],cfg.data());groupIncluded=true;if(locked){if(closure.exists()){add([...path,'accounting','closure'],closure.data());closureIncluded=true;}for(const h of history.docs){add([...path,'accountingClosureHistory',h.id],h.data());closureIncluded=true;}for(const k of GROUP_ARCHIVE_COLLECTIONS)await list([...path,k]);}}
   const guests=await db.getDocsFromServer(db.query(db.collection(f,'guestInvites'),db.where('tripId','==',t)));
   for(const g of guests.docs){ensure();const v=g.data();if(v.tripId!==t||!/^[a-f0-9]{48}$/.test(v.participantId??''))throw Error('초대 기록 확인');add([...path,'guestHistory',v.participantId],{name:v.name,sourceActive:v.active===true,acceptedAt:v.acceptedAt??null});
    for(const s of new Set([...ss,...menus])){ensure();const orders=await db.getDocsFromServer(db.collection(f,'guestInvites',g.id,'menuOrders',s,'items'));for(const row of orders.docs){if(!itemIds.get(s)?.has(row.id))throw Error('초대 주문의 원본 메뉴 누락');add([...path,'menus',s,'items',row.id,'guestOrders',v.participantId],{name:v.name,qty:row.data().qty});}}
   }
  }
  if(full){ensure();if(documentSignature(await readConfig())!==cfgSignature)throw Error('백업 중 공동정산 설정이 변경되었습니다. 다시 백업하세요.');if(locked&&(documentSignature(await readClosure())!==closureSignature||collectionSignature(await readHistory())!==historySignature))throw Error('백업 중 정산 확인 상태가 변경되었습니다. 다시 백업하세요.');}
  // Expense edits do not necessarily increment the trip root revision.
  ensure();if(expenseSignature!==null&&collectionSignature(await db.getDocsFromServer(db.collection(f,...path,'expenses')))!==expenseSignature)throw Error('백업 중 지출이 변경되었습니다. 다시 백업하세요.');
  ensure();if(linkSignature!==null&&collectionSignature(await db.getDocsFromServer(db.collection(f,...path,'segmentExpenseLinks')))!==linkSignature)throw Error('백업 중 실제 지출 연결이 변경되었습니다. 다시 백업하세요.');
  ensure();if(documentSignature(await db.getDocFromServer(rootRef))!==rootSignature)throw Error('백업 중 여행 또는 일정 변경번호가 달라졌습니다. 다시 백업하세요.');const after=await session();if(after.role!=='master'||after.uid!==u.uid)throw Error('계정이 변경되었습니다.');
  const baseSchema=closureIncluded?4:groupIncluded?3:full?2:1;const routeSchema=linkCount?10:root.data().route?.bookingSummaries?9:root.data().route?.serviceSummaries?8:root.data().route?.services?7:root.data().route?6:itineraryIncluded?5:baseSchema;const hasWaypoints=Object.hasOwn(root.data().route??{},'waypoints');const value={format:'tripoh-travel-archive',schema:hasWaypoints?11:routeSchema,...(hasWaypoints?{routeSchema}:{}),...(root.data().route?{recordCount:records.length}:{}),...(linkCount?{linkCount}:{}),...(itineraryIncluded?{baseSchema}:{}),tripId:t,beganAt,finishedAt:new Date().toISOString(),complete:false,consistency:'sequential-server-reads',excludes:[...(full?['otherMembersPersonalChecks','liveGuestTokens']:['personalChecks','guestInvites']),'members','groups','system','shareRegistry','sharedTrips','privateExpenses',...(!full?['groupAccounting']:[])],records};
  validateArchive(value);if(archiveBaseSchema(value)===4)await verifyArchivedClosure(value.records);ensure();const finalUser=await session();if(finalUser.uid!==u.uid||finalUser.role!=='master')throw Error('계정 변경');return value;
 }};
}

