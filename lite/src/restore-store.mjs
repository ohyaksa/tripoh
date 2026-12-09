// V33: bounded atomic core restore only. No silent loss, no identity guessing, no overwrite.
import {validateArchive} from './backup-store.mjs';
import {tripData,scheduleData,expenseData} from './travel-store.mjs';
import {checkData} from './trip-extras.mjs';
export const MAX_RESTORE_RECORDS=8;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const same=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
const strict=(raw,normalized,kind)=>{if(!same(raw,normalized))throw Error('원본 필드 또는 값의 추가 확인 필요: '+kind);return normalized;};
const withArchive=(raw,d)=>{if(Object.hasOwn(raw,'archived')){if(typeof raw.archived!=='boolean')throw Error('보관 상태 확인');d.archived=raw.archived;}return d;};
const str=(v,n,required=false)=>{if(typeof v!=='string'||v.length>n||(required&&!v.trim()))throw Error('문자열 확인');return v;};
const dates=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw Error('공지 날짜 확인');return v;};
export function planCoreRestore(archive,{targetTripId,groupId,memberIds=[]}={}){
 validateArchive(archive);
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
  const roster=await db.getDocsFromServer(db.query(db.collection(f,'members'),db.where('groupId','==',groupId)));
  return planCoreRestore(archive,{targetTripId,groupId,memberIds:roster.docs.map(d=>d.data().memberId)});
 }
 return {inspect,async restore(archive,groupId,targetTripId,confirmation){
  if(confirmation!=='RESTORE_NEW_TRIP')throw Error('새 여행 복구 명시 확인 필요');
  const user=await master(),plan=await inspect(archive,groupId,targetTripId);const current=await master();if(user.uid!==current.uid)throw Error('계정 변경');
  await db.runTransaction(f,async tx=>{const refs=plan.writes.map(w=>db.doc(f,...w.path));const existing=await Promise.all(refs.map(r=>tx.get(r)));if(existing.some(x=>x.exists()))throw Error('대상 경로가 이미 존재합니다. 덮어쓰지 않습니다.');for(const [i,r] of refs.entries())tx.set(r,plan.writes[i].data);});
  return {tripId:plan.targetTripId,records:plan.records};
 }};
}
