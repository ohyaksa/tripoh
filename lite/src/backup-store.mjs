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
export function validateArchive(v){
 if(!plain(v)||v.format!=='tripoh-travel-archive'||![1,2,3,4].includes(v.schema)||!id(v.tripId)||!Array.isArray(v.records)||v.records.length>MAX_DOCS)throw Error('여행 백업 형식 확인');
 const paths=new Set();let root=0;
 for(const r of v.records){if(!plain(r)||!Array.isArray(r.path)||r.path.some(x=>!id(x))||r.path[0]!=='trips'||r.path[1]!==v.tripId||!plain(r.data))throw Error('여행 경로/자료 확인');const p=r.path;const extended=v.schema>=2&&(p.length===4&&['guestHistory','guideNotes'].includes(p[2])||p.length===6&&p[2]==='personalChecks'&&p[3]==='master'&&p[4]==='items'||p.length===8&&p[2]==='menus'&&p[4]==='items'&&p[6]==='guestOrders');const valid=extended||v.schema>=3&&isGroupArchivePath(p)||v.schema===4&&isClosureArchivePath(p)||p.length===2||p.length===4&&['schedules','expenses','notices','checklists','cars','menus'].includes(p[2])||p.length===6&&((p[2]==='schedules'&&p[4]==='photos'&&/^[1-5]$/.test(p[5]))||(p[2]==='expenses'&&p[4]==='receipts'&&/^[1-3]$/.test(p[5]))||(p[2]==='menus'&&p[4]==='items'))||p.length===8&&p[2]==='menus'&&p[4]==='items'&&p[6]==='orders';
  if(!valid)throw Error('허용되지 않은 백업 경로');const key=p.join('/');if(paths.has(key))throw Error('중복 백업 경로');paths.add(key);if(p.length===2)root++;
 }
 if(root!==1)throw Error('여행 원본 문서 없음');
 for(const r of v.records)if(r.path.length>2&&r.path[2]!=='personalChecks'&&!paths.has(r.path.slice(0,-2).join('/')))throw Error('상위 기록 누락');
 const group=v.schema>=3?inspectGroupArchive(v.records):null;if(v.schema===4&&!group?.closure)throw Error('확정 이력 누락');if(v.schema>=3&&!group)throw Error('공동정산 백업 설정 누락');
 if(new TextEncoder().encode(JSON.stringify(v)).length>MAX_BYTES)throw Error('백업 용량 제한 초과');
 return {records:v.records.length,tripId:v.tripId,restorable:false,...(group?{group,restoreMode:'새 여행으로 전체 단계별 복원만 지원'}:{}),counts:Object.fromEntries([...new Set(v.records.map(r=>r.path.at(-2)))].map(k=>[k,v.records.filter(r=>r.path.at(-2)===k).length]))};
}
export function createBackupStore({db,f,session}){
 return {async exportTrip(t,{active=()=>true,full=false}={}){
  if(!id(t))throw Error('여행 선택 필요');const u=await session();if(u.role!=='master')throw Error('마스터만 가능');
  const records=[];let bytes=0;const ensure=()=>{if(!active())throw Error('백업 작업이 취소되었습니다.');};
  function add(path,data){ensure();const r={path,data:JSON.parse(JSON.stringify(data))};bytes+=new TextEncoder().encode(JSON.stringify(r)).length;if(records.length>=MAX_DOCS||bytes>MAX_BYTES-4096)throw Error('백업 최대 용량 또는 문서 수 초과. 일부 자료만 저장하지 않습니다.');records.push(r);}
  async function list(path){ensure();const snap=await db.getDocsFromServer(db.collection(f,...path));ensure();for(const row of snap.docs)add([...path,row.id],row.data());return snap.docs.map(x=>x.id);}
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
  const root=await db.getDocFromServer(db.doc(f,...path));if(!root.exists())throw Error('여행 없음');add(path,root.data());const beganAt=new Date().toISOString();
  const ss=await list([...path,'schedules']),es=await list([...path,'expenses']);for(const k of ['notices','checklists','cars'])await list([...path,k]);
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
  ensure();const after=await session();if(after.role!=='master'||after.uid!==u.uid)throw Error('계정이 변경되었습니다.');
  const value={format:'tripoh-travel-archive',schema:closureIncluded?4:groupIncluded?3:full?2:1,tripId:t,beganAt,finishedAt:new Date().toISOString(),complete:false,consistency:'sequential-server-reads',excludes:[...(full?['otherMembersPersonalChecks','liveGuestTokens']:['personalChecks','guestInvites']),'members','groups','system','shareRegistry','sharedTrips','privateExpenses',...(!full?['groupAccounting']:[])],records};
  validateArchive(value);if(value.schema===4)await verifyArchivedClosure(value.records);ensure();const finalUser=await session();if(finalUser.uid!==u.uid||finalUser.role!=='master')throw Error('계정 변경');return value;
 }};
}
