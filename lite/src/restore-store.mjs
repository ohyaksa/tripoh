import {destinationData,visitData} from './multi-destination.mjs';
import {inspectGroupArchive,isGroupArchivePath,isClosureArchivePath,normalizedClosure,normalizedClosureHistory,verifyArchivedClosure} from './group-archive.mjs';
import {settlementKrw} from './expense-fx.mjs';
import {validGuideKey,guideNoteData} from './guide-notes.mjs';
import {inMemberGroup} from './core.mjs';
// V33: bounded atomic core restore only. No silent loss, no identity guessing, no overwrite.
import {validateArchive,archiveBaseSchema,itineraryHistoryData} from './backup-store.mjs';
import {tripData,scheduleData,expenseData} from './travel-store.mjs';
import {checkData,carData} from './trip-extras.mjs';
import {validImage} from './media-store.mjs';
import {menuItem,quantity} from './menu-store.mjs';
export const MAX_RESTORE_RECORDS=8;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const same=(a,b)=>exact(a,b);
const strict=(raw,normalized,kind)=>{if(!same(raw,normalized))throw Error('원본 필드 또는 값의 추가 확인 필요: '+kind);return normalized;};
const withArchive=(raw,d)=>{if(Object.hasOwn(raw,'archived')){if(typeof raw.archived!=='boolean')throw Error('보관 상태 확인');d.archived=raw.archived;}return d;};
const str=(v,n,required=false)=>{if(typeof v!=='string'||v.length>n||(required&&!v.trim()))throw Error('문자열 확인');return v;};
const dates=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw Error('공지 날짜 확인');return v;};
export function planCoreRestore(archive,{targetTripId,groupId,memberIds=[]}={}){
 validateArchive(archive);if(archive.schema>=3)throw Error('공동정산이 포함된 백업은 전체 복원 지원이 완료될 때까지 복원할 수 없습니다. 일부만 복원하지 않습니다.');
 if(!id(targetTripId)||targetTripId===archive.tripId||!id(groupId))throw Error('새 여행 ID 및 대상 그룹 확인');
 if(archive.records.length>MAX_RESTORE_RECORDS)throw Error('현재 원자적 복구 한도: 여행 포함 8문서. 전체 자료 복구는 후속 기능 필요.');
 const root=archive.records.find(r=>r.path.length===2).data;
 if(root.groupId!==groupId)throw Error('다른 그룹으로의 이전은 명시적 회원 매핑 필요');
 if(root.archived===true||root.status==='여행완료')throw Error('보관 또는 완료 여행의 복구는 별도 절차 필요');
 const validMembers=new Set(['master',...memberIds]);
 const person=x=>{if(!validMembers.has(x))throw Error('원래 작성자 또는 배정 회원 확인 필요');return x;};
 const normalized=withArchive(root,tripData(root));
 if(Object.hasOwn(root,'shareEpoch')){if(!Number.isSafeInteger(root.shareEpoch)||root.shareEpoch<0)throw Error('공유 상태 확인');normalized.shareEpoch=root.shareEpoch;}
 strict(root,normalized,'trip');
 const writes=[{path:['trips',targetTripId],data:{...normalized,shareEpoch:0,archived:false}}];
 const scheduleIds=new Set(archive.records.filter(r=>r.path.length===4&&r.path[2]==='schedules').map(r=>r.path[3]));
 for(const r of archive.records.filter(r=>r.path.length>2)){
  const d=r.data,k=r.path[2];let value;
  if(r.path.length!==4||!['schedules','expenses','notices','checklists','cars'].includes(k))throw Error('사진·영수증·메뉴·주문 포함 백업은 현재 복구 범위 밖입니다. 일부만 저장하지 않습니다.');
  if(k==='schedules')value=withArchive(d,scheduleData(d));
  if(k==='expenses'){if(d.scheduleId&&!scheduleIds.has(d.scheduleId))throw Error('연결 일정 누락');value=withArchive(d,expenseData(d,person(d.authorMemberId)));}
  if(k==='notices'){if(!/^[1-5]$/.test(r.path[3]))throw Error('공지 슬롯 확인');value={title:str(d.title,30,true),body:str(d.body,300),date:dates(str(d.date,10,true))};}
  if(k==='checklists'){value=checkData(d,d.assignee?person(d.assignee):'');if(d.ledgerExpenseId&&!archive.records.some(x=>x.path.length===4&&x.path[2]==='expenses'&&x.path[3]===d.ledgerExpenseId))throw Error('구입품목 연결 지출 누락');}
  if(k==='cars'){
   if(!Array.isArray(d.riderIds)||!Array.isArray(d.riders)||d.riderIds.length!==d.riders.length||new Set(d.riderIds).size!==d.riderIds.length||d.riderIds.includes(d.driverId)||!Number.isInteger(d.capacity)||d.capacity<1||d.capacity>20||d.riders.length>d.capacity-1)throw Error('차량 ID·정원 확인 필요');
   value={name:str(d.name,80,true),capacity:d.capacity,driver:str(d.driver,80),riders:d.riders.map(x=>str(x,80,true)),driverId:d.driverId?person(d.driverId):'',riderIds:d.riderIds.map(person)};
  }
  writes.push({path:['trips',targetTripId,...r.path.slice(2)],data:strict(d,value,k)});
 }
 return {format:'tripoh-core-restore-plan',sourceTripId:archive.tripId,targetTripId,groupId,records:writes.length,excludes:['personalChecks','members','groups','system','shareRegistry','sharedTrips'],writes};
}
export function createCoreRestoreStore({db,f,session,randomId}){
 const master=async()=>{const s=await session();if(s.role!=='master')throw Error('마스터만 복구 가능');return s;};
 async function inspect(archive,groupId,targetTripId=randomId()){
  await master();const group=await db.getDocFromServer(db.doc(f,'groups',groupId));if(!group.exists())throw Error('대상 그룹 없음');
  const roster=await db.getDocsFromServer(db.collection(f,'members'));
  return planCoreRestore(archive,{targetTripId,groupId,memberIds:roster.docs.map(d=>d.data()).filter(m=>inMemberGroup(m,groupId)).map(m=>m.memberId)});
 }
 return {inspect,async restore(archive,groupId,targetTripId,confirmation){
  if(confirmation!=='RESTORE_NEW_TRIP')throw Error('새 여행 복구 명시 확인 필요');
  const user=await master(),plan=await inspect(archive,groupId,targetTripId);const current=await master();if(user.uid!==current.uid)throw Error('계정 변경');
  // Historic FX must use staged replay to respect Firestore's evaluation limit.
  if(plan.writes.some(w=>w.path[2]==='expenses'&&w.data.fx?.history?.length))return createFullRestoreStore({db,f,session,randomId}).restore(archive,groupId,targetTripId,confirmation);
  await db.runTransaction(f,async tx=>{const refs=plan.writes.map(w=>db.doc(f,...w.path));const existing=await Promise.all(refs.map(r=>tx.get(r)));if(existing.some(x=>x.exists()))throw Error('대상 경로가 이미 존재합니다. 덮어쓰지 않습니다.');for(const [i,r] of refs.entries())tx.set(r,plan.writes[i].data);});
  return {tripId:plan.targetTripId,records:plan.records};
 }};
}

/* V42 staged recovery: no visible root until every record has been acknowledged. */
export const MAX_STAGE_BATCH=4;
const ordered=v=>Array.isArray(v)?v.map(ordered):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const canonical=v=>JSON.stringify(ordered(JSON.parse(JSON.stringify(v))));
const exact=(a,b)=>canonical(a)===canonical(b);
function timestampData(v){if(v===null)return null;if(!v||!Number.isSafeInteger(v.seconds)||!Number.isInteger(v.nanoseconds)||v.nanoseconds<0||v.nanoseconds>=1e9||v.seconds< -62135596800||v.seconds>253402300799||Object.keys(v).some(k=>!['seconds','nanoseconds','type'].includes(k)))throw Error('원본 시간 형식 확인');return {seconds:v.seconds,nanoseconds:v.nanoseconds};}
function normalizedRecord(raw,d,kind){const source={...raw};for(const k of ['savedAt','acceptedAt'])if(Object.hasOwn(source,k))source[k]=timestampData(source[k]);if(!exact(source,d))throw Error('원본 필드 또는 값의 추가 확인 필요: '+kind);return d;}
export function planFullRestore(archive,{targetTripId,groupId,memberIds=[]}={}){
 validateArchive(archive);const base=archiveBaseSchema(archive);if(base>=3)inspectGroupArchive(archive.records,{memberIds});if(!id(targetTripId)||targetTripId===archive.tripId||!id(groupId))throw Error('새 여행 ID 및 대상 그룹 확인');
 const original=archive.records.find(r=>r.path.length===2).data;if(original.groupId!==groupId)throw Error('동일 그룹에서만 복원할 수 있습니다.');
 const people=new Set(['master',...memberIds]),person=x=>{if(!people.has(x))throw Error('원래 작성자 또는 배정 회원 확인 필요: '+x);return x;};
 const normalized=withArchive(original,tripData(original));if(Object.hasOwn(original,'shareEpoch')){if(!Number.isSafeInteger(original.shareEpoch)||original.shareEpoch<0)throw Error('공유 상태 확인');normalized.shareEpoch=original.shareEpoch;}
 if(archive.schema>=5&&Object.hasOwn(original,'scheduleRevision'))normalized.scheduleRevision=original.scheduleRevision;if(archive.schema>=6)Object.assign(normalized,{route:original.route,routeWrite:original.routeWrite});normalizedRecord(original,normalized,'trip');const {scheduleRevision,...rootFields}=normalized;const root={...rootFields,...(archive.schema>=6?{scheduleRevision}:{}),shareEpoch:0,archived:original.archived===true};
 const source=new Map(archive.records.map(r=>[r.path.slice(2).join('/'),r.data])),exists=(...p)=>source.has(p.join('/')),writes=[];
 for(const r of archive.records.filter(r=>r.path.length>2)){const p=r.path.slice(2),d=r.data,k=p[0],len=p.length;let v,rank=0;
  if(archive.schema>=6&&k==='destinations'&&len===2){
   const {id,...row}=destinationData({...d,id:p[1]});v=row;rank=-2;
  }else if(archive.schema>=6&&k==='visits'&&len===2){
   const {id,order,...row}=visitData({...d,id:p[1],order:root.route.visits.indexOf(p[1])},root);v=row;rank=-1;
  }else if(archive.schema>=7&&k==='segmentServices'&&len===2){v=d;rank=0;
  }else if(archive.schema>=8&&k==='segmentServiceSummaries'&&len===2){v=d;rank=1;
  }else if(archive.schema>=9&&k==='segmentBookingSummaries'&&len===2){v=d;rank=1;
  }else if((archive.schema===10||archive.schema===11&&archive.routeSchema===10)&&k==='segmentExpenseLinks'&&len===2){v=d;rank=3;
  }else if(archive.schema===11&&k==='segmentWaypoints'&&len===2){v=d;rank=2;
  }else if(archive.schema===11&&k==='segmentWaypointNotes'&&len===2){v=d;rank=3;
  }else if(k==='schedules'&&len===2){v=withArchive(d,scheduleData(d));rank=1;}
  else if(k==='expenses'&&len===2){if(d.scheduleId&&!exists('schedules',d.scheduleId))throw Error('연결 일정 누락');v=withArchive(d,expenseData(d,person(d.authorMemberId)));rank=2;}
  else if(k==='guideNotes'&&len===2){if(!validGuideKey(p[1]))throw Error('상황 메모 항목 확인');v=guideNoteData(d);rank=1;}
  else if(k==='notices'&&len===2){if(!/^[1-5]$/.test(p[1]))throw Error('공지 슬롯 확인');v={title:str(d.title,30,true),body:str(d.body,300),date:dates(str(d.date,10,true))};rank=1;}
  else if(k==='checklists'&&len===2){v=checkData(d,d.assignee?person(d.assignee):'');if(d.ledgerExpenseId&&!exists('expenses',d.ledgerExpenseId))throw Error('구입품목 연결 지출 누락');rank=3;}
  else if(k==='cars'&&len===2){if(Object.hasOwn(d,'riderIds')||Object.hasOwn(d,'driverId')){if(!Array.isArray(d.riderIds)||!Array.isArray(d.riders)||d.riderIds.length!==d.riders.length||new Set(d.riderIds).size!==d.riderIds.length||d.riderIds.includes(d.driverId)||!Number.isInteger(d.capacity)||d.capacity<1||d.capacity>20||d.riders.length>d.capacity-1)throw Error('차량 ID·정원 확인 필요');v={name:str(d.name,80,true),capacity:d.capacity,driver:str(d.driver,80),riders:d.riders.map(x=>str(x,80,true)),driverId:d.driverId?person(d.driverId):'',riderIds:d.riderIds.map(person)};}else v=carData(d);rank=1;}
  else if(k==='personalChecks'&&len===4&&p[1]==='master'&&p[2]==='items'){if(d.assignee!=='master'||d.ledgerExpenseId)throw Error('개인 준비물 권한 확인');v=checkData(d,'master');rank=1;}
  else if(k==='guestHistory'&&len===2){if(!/^[a-f0-9]{48}$/.test(p[1])||typeof d.sourceActive!=='boolean')throw Error('초대 이력 형식 확인');v={name:str(d.name,80,true),sourceActive:d.sourceActive,acceptedAt:timestampData(d.acceptedAt)};rank=1;}
  else if(k==='menus'&&len===2){if(!exists('schedules',p[1])||typeof d.open!=='boolean')throw Error('연결 메뉴 일정 확인');v={open:d.open};rank=2;}
  else if(k==='menus'&&len===4&&p[2]==='items'){if(typeof d.enabled!=='boolean')throw Error('메뉴 판매 상태 확인');v={...menuItem(d),enabled:d.enabled};rank=3;}
  else if(k==='menus'&&len===6&&p[2]==='items'&&p[4]==='orders'){person(p[5]);if(p[5]!=='master'&&!/^[a-f0-9]{48}$/.test(p[5]))throw Error('주문자 ID 확인');v={name:str(d.name,80,true),qty:quantity(d.qty)};rank=4;}
  else if(k==='menus'&&len===6&&p[2]==='items'&&p[4]==='guestOrders'){const g=source.get('guestHistory/'+p[5]);if(!g||g.name!==d.name)throw Error('초대 주문자 이력 불일치');v={name:str(d.name,80,true),qty:quantity(d.qty)};rank=4;}
  else if(k==='covers'&&len===2&&p[1]==='primary'){if(!validImage(d,false))throw Error('대표사진 원본 규격 확인');v={image:d.image,width:d.width,height:d.height};if(Object.hasOwn(d,'savedAt')){v.savedAt=timestampData(d.savedAt);if(v.savedAt===null)throw Error('사진 시간 확인');}rank=3;}
  else if(len===4&&((k==='schedules'&&p[2]==='photos')||(k==='expenses'&&p[2]==='receipts'))){if(!validImage(d,k==='expenses'))throw Error('사진·영수증 원본 규격 확인');v={image:d.image,width:d.width,height:d.height};if(Object.hasOwn(d,'savedAt')){v.savedAt=timestampData(d.savedAt);if(v.savedAt===null)throw Error('사진 시간 확인');}rank=3;}
  else if(archive.schema>=5&&k==='itineraryChanges'&&len===2){v={...itineraryHistoryData(d),restoredFrom:d.restoredFrom??archive.tripId};rank=1;}
  else if(base===4&&isClosureArchivePath(r.path)){v=k==='accounting'?normalizedClosure(d):normalizedClosureHistory(d);rank=k==='accounting'?9:8;}
  else if(base>=3&&isGroupArchivePath(r.path)){v=d;rank=k==='accounting'?5:k==='accountingExpenseVoids'||k==='accountingTransferVoids'?7:6;}
  else throw Error('지원하지 않는 복원 자료: '+p.join('/'));
  writes.push({path:['trips',targetTripId,...p],data:isClosureArchivePath(r.path)||k==='itineraryChanges'?v:normalizedRecord(d,v,k),rank});
 }
 writes.sort((a,b)=>a.rank-b.rank||a.path.join('/').localeCompare(b.path.join('/')));
 return {format:'tripoh-staged-restore-plan',sourceTripId:archive.tripId,targetTripId,groupId,root,records:writes.length+1,writes,excludes:archive.schema>=2?['otherMembersPersonalChecks','liveGuestTokens','members','groups','system','shareRegistry','sharedTrips','privateExpenses']:['personalChecks','guestInvites','members','groups','system','shareRegistry','sharedTrips']};
}
export function restorePrefixes(w){
 const k=w.path[2],d=w.data;
 if(['expenses','accountingExpenses'].includes(k)&&w.path.length===4&&d.fx?.history?.length){
  const payments=[...d.fx.history,d.fx.payment];
  return payments.map((payment,index)=>({...d,amount:settlementKrw(payment),fx:{payment,history:payments.slice(0,index)}}));
 }
 if(k==='accountingClassifications'&&d.history?.length){
  const {history,...final}=d,meaning=h=>({sourceId:d.sourceId,kind:h.kind,payerId:h.payerId,beneficiaryId:h.beneficiaryId});
  return [...history.map((h,i)=>({...meaning(h),...(i?{history:history.slice(0,i)}:{})})),{...final,history}];
 }
 return [d];
}
async function planHash(plan){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(plan)));return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');}
const fromDb=v=>{const d=JSON.parse(JSON.stringify(v));if(d.state==='closed'&&d.snapshot)return normalizedClosure(d);if(d.closure&&d.reopenedAt)return normalizedClosureHistory(d);for(const k of ['savedAt','acceptedAt'])if(Object.hasOwn(d,k))d[k]=timestampData(d[k]);return d;};
const toDb=(db,v)=>{const d={...v};const ts=t=>new db.Timestamp(t.seconds,t.nanoseconds);if(d.state==='closed'&&d.snapshot)return {...d,startedAt:ts(d.startedAt),closedAt:ts(d.closedAt)};if(d.closure&&d.reopenedAt)return {...d,closure:toDb(db,d.closure),reopenedAt:ts(d.reopenedAt)};for(const k of ['savedAt','acceptedAt'])if(d[k]!=null)d[k]=new db.Timestamp(d[k].seconds,d[k].nanoseconds);return d;};
export function createFullRestoreStore({db,f,session,randomId}){
 const master=async()=>{const s=await session();if(s.role!=='master'||!s.uid)throw Error('마스터만 복원 가능');return s;},ref=(...p)=>db.doc(f,...p);
 async function inspect(archive,groupId,targetTripId=randomId()){await master();const group=await db.getDocFromServer(ref('groups',groupId));if(!group.exists())throw Error('대상 그룹 없음');const roster=await db.getDocsFromServer(db.collection(f,'members'));const plan=planFullRestore(archive,{groupId,targetTripId,memberIds:roster.docs.map(d=>d.data()).filter(m=>inMemberGroup(m,groupId)).map(m=>m.memberId)});if(archiveBaseSchema(archive)===4)await verifyArchivedClosure(archive.records);return {...plan,hash:await planHash(plan)};}
 async function restore(archive,groupId,targetTripId,confirmation,{active=()=>true,onProgress=()=>{}}={}){
  if(confirmation!=='RESTORE_NEW_TRIP')throw Error('새 여행 복원 명시 확인 필요');const user=await master(),p=await inspect(archive,groupId,targetTripId),job=ref('restoreJobs',targetTripId),root=ref('trips',targetTripId),marker={ownerUid:user.uid,hash:p.hash,records:p.records,root:p.root,state:'open'};
  const ensure=async()=>{if(!active()||(await master()).uid!==user.uid)throw Error('복원 일시 중지 · 같은 파일과 복원 ID로 이어서 실행하세요.');};
  await ensure();const already=await db.runTransaction(f,async tx=>{const [a,b]=await Promise.all([tx.get(job),tx.get(root)]);if(a.exists()){const v=a.data();if(!exact({...v,state:'open'},marker))throw Error('기존 복원 작업과 파일·계정 불일치');if(v.state==='done'&&b.exists()&&exact(b.data(),p.root))return true;if(v.state!=='open'||b.exists())throw Error('복원 상태 확인 필요');return false;}if(b.exists())throw Error('대상 여행이 이미 존재합니다.');tx.set(job,marker);return false;});
  if(already)return {tripId:targetTripId,records:p.records,resumed:true};
  let done=0;
  const needsReplay=w=>restorePrefixes(w).length>1;
  // Reconstruct exact known prefixes; an unrelated existing row is never overwritten.
  async function replay(w){
   const prefixes=restorePrefixes(w),r=ref(...w.path);
   if(!exact(prefixes.at(-1),w.data))throw Error('복원 원본 이력 불일치');
   for(;;){await ensure();const complete=await db.runTransaction(f,async tx=>{
    const [stage,existing,row]=await Promise.all([tx.get(job),tx.get(root),tx.get(r)]);
    if(!stage.exists()||!exact(stage.data(),marker)||existing.exists())throw Error('복원 작업 상태가 변경되었습니다.');
    if(!row.exists()){tx.set(r,toDb(db,prefixes[0]));return false;}
    const at=prefixes.findIndex(v=>exact(fromDb(row.data()),v));if(at<0)throw Error('대상 외화 이력이 다릅니다. 덮어쓰지 않습니다.');
    if(at===prefixes.length-1)return true;
    const next=prefixes[at+1];tx.set(r,toDb(db,next));return false;
   });if(complete)return;}
  }
  for(let i=0;i<p.writes.length;){await ensure();if(needsReplay(p.writes[i])){await replay(p.writes[i++]);done++;onProgress({done,total:p.records,stage:'writing'});continue;}const rank=p.writes[i].rank,chunk=[],cap=rank===2?1:MAX_STAGE_BATCH;while(i<p.writes.length&&p.writes[i].rank===rank&&chunk.length<cap&&!needsReplay(p.writes[i]))chunk.push(p.writes[i++]);await db.runTransaction(f,async tx=>{const [stage,existing,...rows]=await Promise.all([tx.get(job),tx.get(root),...chunk.map(w=>tx.get(ref(...w.path)))]);if(!stage.exists()||!exact(stage.data(),marker)||existing.exists())throw Error('복원 작업 상태가 변경되었습니다.');for(let j=0;j<chunk.length;j++){const w=chunk[j],row=rows[j];if(row.exists()){if(!exact(fromDb(row.data()),w.data))throw Error('대상 경로에 다른 자료가 있습니다. 덮어쓰지 않습니다.');}else tx.set(ref(...w.path),toDb(db,w.data));}});done+=chunk.length;onProgress({done,total:p.records,stage:'writing'});}
  await ensure();await db.runTransaction(f,async tx=>{const [a,b]=await Promise.all([tx.get(job),tx.get(root)]);if(!a.exists()||!exact(a.data(),marker)||b.exists())throw Error('복원 공개 전 상태 확인');tx.set(root,p.root);tx.update(job,{state:'done'});});onProgress({done:p.records,total:p.records,stage:'done'});return {tripId:targetTripId,records:p.records};
 }return {inspect,restore};
}

