import {checkedTransport} from './plan-trusted-transport.mjs';
import {readTrustedTripInventory} from './plan-vnext-inventory-local.mjs';
// Trusted local-only snapshot authority; never imported by a browser or production adapter.
// It issues authenticated encrypted snapshots from actual demo server data, not caller-supplied writes.
import {request} from 'node:http';
import {openSync,closeSync,readFileSync,writeFileSync,fstatSync,constants,fsyncSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {randomBytes,randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import {sealRecovery,openRecovery,validatePlanArchive} from './plan-vnext-recovery.mjs';
import {planFullRestore} from './restore-store.mjs';
import {verifyArchivedClosure} from './group-archive.mjs';
import {readLocalTripInventory} from './plan-vnext-inventory-local.mjs';
const PROJECT='demo-tripoh-g2-003',HOST='127.0.0.1:8787',DB='projects/'+PROJECT+'/databases/(default)',BASE='/v1/'+DB;
const fail=s=>{throw Error(s)};
const id=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(x)?x:fail('ID 확인');
const order=v=>Array.isArray(v)?v.map(order):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,order(v[k])])):v;
const canonical=v=>JSON.stringify(order(v));
const eq=(a,b)=>canonical(a)===canonical(b);
const unpack=v=>{if('nullValue'in v)return null;if('stringValue'in v)return v.stringValue;if('booleanValue'in v)return v.booleanValue;if('integerValue'in v){const n=Number(v.integerValue);if(!Number.isSafeInteger(n))fail('정수 범위');return n;}if('doubleValue'in v)return v.doubleValue;if('timestampValue'in v)return v.timestampValue;if('arrayValue'in v)return (v.arrayValue.values??[]).map(unpack);if('mapValue'in v)return fields(v.mapValue.fields);fail('지원 범위 밖 원본 형식')};
const fields=(v={})=>Object.fromEntries(Object.entries(v).map(([k,x])=>[k,unpack(x)]));
const pack=v=>{if(v===null)return {nullValue:null};if(typeof v==='string')return {stringValue:v};if(typeof v==='boolean')return {booleanValue:v};if(Number.isSafeInteger(v))return {integerValue:String(v)};if(typeof v==='number'&&Number.isFinite(v))return {doubleValue:v};if(Array.isArray(v))return {arrayValue:{values:v.map(pack)}};if(v&&typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,pack(x)]))}};fail('복원 자료 형식')};
const timestamp=v=>{if(!v||!Number.isSafeInteger(v.seconds)||!Number.isInteger(v.nanoseconds)||v.nanoseconds<0||v.nanoseconds>=1e9)fail('복원 시각 확인');return {timestampValue:new Date(v.seconds*1000).toISOString().replace('.000Z','.'+String(v.nanoseconds).padStart(9,'0')+'Z')};};
const wire=v=>Object.fromEntries(Object.entries(v).map(([k,x])=>[k,['savedAt','acceptedAt','startedAt','closedAt','reopenedAt'].includes(k)&&x!==null?timestamp(x):k==='closure'&&x?.state==='closed'?{mapValue:{fields:wire(x)}}:pack(x)]));
const guard=()=>{if(process.env.FIRESTORE_EMULATOR_HOST!==HOST)fail('로컬 격리 실행 전용')};
function localCall(path,body){guard();return new Promise((resolve,reject)=>{const req=request({hostname:'127.0.0.1',port:8787,path:BASE+path,method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},signal:AbortSignal.timeout(20000)},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('error',reject);res.on('end',()=>{try{const v=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');if(res.statusCode<200||res.statusCode>=300)fail('격리 복원 서버 오류 '+res.statusCode+' '+(v.error?.status??''));resolve(v)}catch(e){reject(e)}})});req.on('error',reject);req.end(JSON.stringify(body));});}
async function txrun(fn,transport=null){const DB=transport?transport.database:'projects/'+PROJECT+'/databases/(default)',call=transport?(p,b)=>transport.call(p,b):localCall;const {transaction}=await call('/documents:beginTransaction',{options:{readWrite:{}}});if(!transaction)fail('트랜잭션 확인');
 const tx={doc:async p=>{const r=await call('/documents:batchGet',{transaction,documents:[DB+'/documents/'+p]});return r.find(x=>x.found)?.found?.fields??null;},
 list:async(p,c,where)=>{const r=await call('/documents'+(p?'/'+p:'')+':runQuery',{transaction,structuredQuery:{from:[{collectionId:c}],...(where?{where}:{}),limit:401}});const a=r.filter(x=>x.document).map(x=>({id:x.document.name.split('/').at(-1),fields:x.document.fields??{}}));if(a.length>400)fail('복원 문서 한도');return a;},
 commit:async records=>{if(records.length>400||Buffer.byteLength(canonical(records))>7500000)fail('원자 복원 한도');await call('/documents:commit',{transaction,writes:records.map(r=>({update:{name:DB+'/documents/'+r.path,fields:r.fields},currentDocument:{exists:r.updateGuard===true}}))});}};
 try{const result=await fn(tx);if(!result?.committed)await call('/documents:rollback',{transaction});return result;}catch(e){try{await call('/documents:rollback',{transaction})}catch{}throw e;}}
const legacyCollections=['covers','destinations','visits','segmentServices','segmentServiceSummaries','segmentBookingSummaries','segmentExpenseLinks','segmentWaypoints','segmentWaypointNotes','schedules','expenses','notices','checklists','cars','guideNotes','menus','itineraryChanges','guestHistory','accounting','accountingExpenses','accountingTransfers','accountingClassifications','accountingExpenseVoids','accountingTransferVoids','accountingClosureHistory'];
const recordsOf=async(tx,source,owner,freshOnly=false)=>{const l='trips/'+source,p='planVNextTrips/'+source;if(await tx.doc('tripDeletionJobs/'+source))fail('삭제 잠금');const legacy=await tx.doc(l),root=await tx.doc(p);if(!legacy||!root||fields(legacy).archived===true)fail('원본 여행 확인');
 const records=[{path:'trips',fields:legacy},{path:'planVNextTrips',fields:root}],converted=new Set(),guestTokens=new Set();
 const add=async(parent,relative,collection)=>{const rows=await tx.list(parent,collection);for(const r of rows)records.push({path:relative+'/'+collection+'/'+id(r.id),fields:r.fields});if(records.length>400)fail('복원 한도');return rows;};
 for(const c of legacyCollections){const rows=await add(l,'trips',c);if(c==='schedules'||c==='expenses')for(const r of rows)await add(l+'/'+c+'/'+r.id,'trips/'+c+'/'+r.id,c==='schedules'?'photos':'receipts');
 if(c==='menus')for(const m of rows){const base=l+'/menus/'+m.id,rel='trips/menus/'+m.id;for(const i of await add(base,rel,'items'))for(const k of ['orders','guestOrders'])await add(base+'/items/'+i.id,rel+'/items/'+i.id,k);}}
 await add(l+'/personalChecks/master','trips/personalChecks/master','items');
 await add(p+'/personal/'+id(owner),'planVNextTrips/personal/'+id(owner),'items');
 await add(p,'planVNextTrips','media');
 const items=await add(p,'planVNextTrips','items'),ops=await add(p,'planVNextTrips','ops'),orders={};
 for(const r of items)if(fields(r.fields).kind==='menuItem'){const a=await add(p+'/orders/'+r.id,'planVNextTrips/orders/'+r.id,'people');orders[r.id]=Object.fromEntries(a.map(x=>[x.id,fields(x.fields)]));}
 // Capture historical guest orders without persisting bearer keys. Source invite query is scoped to this trip.
 const legacyMenus=records.filter(r=>/^trips\/menus\/[^/]+$/.test(r.path)).map(r=>r.path.split('/')[2]),legacyHistory=new Set(records.filter(r=>/^trips\/guestHistory\/[^/]+$/.test(r.path)).map(r=>r.path.split('/')[2]));
 const previousHistory=await add(p,'planVNextTrips','restoredGuestHistory');const guests=await tx.list('','guestInvites',{fieldFilter:{field:{fieldPath:'tripId'},op:'EQUAL',value:{stringValue:source}}}),seen=new Set(previousHistory.map(x=>x.id));
 for(const inv of guests){const v=fields(inv.fields),participant=id(v.participantId);if(freshOnly&&v.freshEpoch!==fields(legacy).freshEpoch)fail('이전 초대 이력 재유입 차단');if(!/^[a-f0-9]{48}$/.test(participant)||!/^([a-f0-9]{48})$/.test(inv.id))fail('초대 식별자 확인');guestTokens.add(inv.id);converted.add('guestInvites/'+inv.id);if(seen.has(participant))fail('초대 참가자 중복/매핑 확인');seen.add(participant);
  const history=await tx.list(p+'/guestOrders/'+id(inv.id),'items'),rows={};
  for(const item of history){if(!items.some(x=>x.id===item.id&&fields(x.fields).kind==='menuItem'))fail('초대 주문 원본 메뉴 연결');const qty=fields(item.fields).qty;if(!Number.isInteger(qty)||qty<0||qty>99)fail('초대 주문 수량');Object.defineProperty(rows,id(item.id),{value:qty,enumerable:true});}
  for(const item of history)converted.add(p+'/guestOrders/'+inv.id+'/items/'+item.id);
  if(legacyHistory.has(participant))fail('기존 초대 이력과 활성 초대 참가자 중복');
  if(typeof v.name!=='string'||!v.name.trim()||v.name.length>80)fail('초대 이름 확인');
  records.push({path:'trips/guestHistory/'+participant,fields:{name:pack(v.name),sourceActive:pack(v.active===true),acceptedAt:inv.fields.acceptedAt??{nullValue:null}}});
  for(const menu of legacyMenus){const sourcePath='guestInvites/'+inv.id+'/menuOrders/'+menu;for(const item of await tx.list(sourcePath,'items')){const rp='trips/menus/'+menu+'/items/'+id(item.id);if(!records.some(r=>r.path===rp))fail('구형 초대 주문 원본 메뉴 연결');const qty=fields(item.fields).qty;if(!Number.isInteger(qty)||qty<0||qty>99)fail('구형 초대 주문 수량');records.push({path:rp+'/guestOrders/'+participant,fields:wire({name:v.name,qty})});converted.add(sourcePath+'/items/'+item.id);}}
  if(history.length)records.push({path:'planVNextTrips/restoredGuestHistory/'+participant,fields:wire({participantId:participant,name:typeof v.name==='string'?v.name.slice(0,80):'',sourceActive:v.active===true,orders:rows})});
 }
 // Master archive intentionally excludes other people's personal material, live guest bearer keys and trusted provisioning/proofs.
 const data={root:fields(root),items:Object.fromEntries(items.map(x=>[x.id,fields(x.fields)])),ops:Object.fromEntries(ops.map(x=>[x.id,fields(x.fields)])),orders};
 return {records,data,groupId:fields(legacy).groupId,converted:[...converted],guestTokens:[...guestTokens],menuIds:items.filter(r=>fields(r.fields).kind==='menuItem').map(r=>r.id)};};
const targetPath=(target,p)=>{const [kind,...rest]=p.split('/');if(!['trips','planVNextTrips'].includes(kind))fail('복원 경로 확인');return [kind,id(target),...rest.map(id)].join('/')};
const mac=(key,value)=>createHmac('sha256',key).update(canonical(value)).digest('hex');
const sha=async x=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(x)))).toString('hex');
function verifyCoverage(inv,source,owner,capture){
 const covered=new Set(capture.records.map(r=>targetPath(source,r.path)));for(const path of capture.converted)covered.add(path);
 for(const {path,exists} of inv.linked){if(!exists||covered.has(path))continue;const p=path.split('/');
  if(p[0]==='shareRegistry'||p[0]==='sharedTrips'||p[0]==='restoreJobs')continue; // linked live projections/control only, no restored credential
  if(p[0]==='trips'&&p[1]===source&&(['privateExpenses','privateExpenseRestore'].includes(p[2])||p[2]==='personalChecks'&&p[3]!=='master'))continue;
  if(p[0]==='planVNextTrips'&&p[1]===source&&(p[2]==='personal'&&p[3]!==owner||p[2]==='finance'&&['roster','rosterMembers'].includes(p[3])&&p.length===4||p[2]==='closureProofs'&&p.length===4||p[2]==='restoreMeta'&&p[3]==='source'&&p.length===4))continue;
  if(p[0]==='planVNextTrips'&&p[1]===source&&p[2]==='guestMenus'&&capture.guestTokens.includes(p[3])&&p[4]==='items'&&capture.menuIds.includes(p[5])&&p.length===6)continue;
  fail('백업 인벤토리 미분류 자료 · 원본 보존 및 복원 준비 중단');
 }
}
// The authority key is in-memory only; this is a local feasibility gate, not a production trust service.
function localKey(file){if(!file)return randomBytes(32);if(!isAbsolute(file))fail('절대 경로 서명키 확인');let fd;try{try{fd=openSync(file,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);writeFileSync(fd,randomBytes(32));fsyncSync(fd);closeSync(fd);fd=undefined;}catch(e){if(e.code!=='EEXIST')throw e;}fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW);const st=fstatSync(fd);if(!st.isFile()||st.nlink!==1||(st.mode&0o077)!==0||st.uid!==process.getuid()||st.size!==32)fail('서명키 소유권·권한 확인');return readFileSync(fd);}finally{if(fd!==undefined)closeSync(fd);}}
export function createLocalRestoreAuthority(options={}){
 guard();return createRestoreAuthority(options);
}
export function createTrustedRestoreAuthority(t,{keyFile}={}){
 checkedTransport(t);const a=createRestoreAuthority({freshOnly:true,keyFile,replayProtection:true,requireGeneration:true,transport:t});
 return Object.freeze({reserveTarget:a.reserveTarget,exportSnapshot:a.exportSnapshot,restoreSnapshot:a.restoreSnapshot});
}
function createRestoreAuthority({freshOnly=false,keyFile=null,replayProtection=false,requireGeneration=false,transport=null}={}){
 const marker=transport?transport.marker:{projectId:PROJECT,databaseId:'(default)',generation:'g3-010-fresh',schema:'tripoh-plan-v2'};
 const transact=fn=>txrun(fn,transport),inventory=transport?(t,u)=>readTrustedTripInventory(transport,t,u):readLocalTripInventory;
if((replayProtection||requireGeneration)&&(!freshOnly||!keyFile))fail('신규 신뢰 백업 설정');if(keyFile&&!freshOnly)fail('신규 DB 서명키 전용');const signingKey=localKey(keyFile),reserved=new Set();const reserveTarget=()=>{const t="restore_"+randomBytes(16).toString("hex");reserved.add(t);return t;};
 async function master(tx,uid){if(fields(await tx.doc('system/master')??{}).uid!==uid)fail('현재 마스터만 가능');if(requireGeneration&&!eq(fields(await tx.doc('system/freshGeneration')??{}),marker))fail('신규 DB 세대 확인');}
 async function exportSnapshot({sourceTripId,masterUid,pass}){const source=id(sourceTripId),owner=id(masterUid);
  const before=await inventory(source,owner);
  const result=await transact(async tx=>{await master(tx,owner);const capture=await recordsOf(tx,source,owner,freshOnly),{records,data,groupId}=capture;if(freshOnly){const h=fields(records[0].fields);if(!/^[0-9a-f-]{36}$/.test(h.freshEpoch??''))fail('이전 세대 백업 차단');if(records.some(r=>r.path.startsWith('trips/')&&!/^trips\/(destinations|visits|guestHistory)\//.test(r.path)))fail('이전 저장 자료 재유입 차단');}id(groupId);verifyCoverage(before,source,owner,capture);
   await validatePlanArchive({format:'tripoh-vnext-archive',version:1,scope:'shared',owner,trip:source,data,digest:await sha(data)});
   const payload={format:'tripoh-local-restore',version:1,source,owner,groupId,records,...(freshOnly?{freshOnly:true}:{}),...(transport?{databaseGeneration:marker}:{}),excludes:['otherOwnersPersonal','legacyPrivateExpenses','liveGuestBearerKeys','roster','closureProofs','shareTokens'],capturedAt:new Date().toISOString()};return {payload,signature:mac(signingKey,payload)};});
  const after=await inventory(source,owner);if(!eq(before.linked,after.linked))fail('백업 인벤토리 변경 · 다시 시도');
  return sealRecovery(result,pass,'local-restore',owner,source);
 }
 async function restoreSnapshot({sourceTripId,targetTripId,masterUid,pass,envelope,confirmation}){const source=id(sourceTripId),target=id(targetTripId),owner=id(masterUid);if(!reserved.has(target)||source===target||confirmation!=='RESTORE_NEW_LOCKED_TRIP')fail('새 격리 여행 복원 확인');
  const {payload,signature}=await openRecovery(envelope,pass,'local-restore',owner,source);if(!payload||(transport&&!eq(payload.databaseGeneration,marker))||(freshOnly&&payload.freshOnly!==true)||payload.source!==source||payload.owner!==owner||typeof signature!=='string'||!/^[0-9a-f]{64}$/.test(signature)||!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(mac(signingKey,payload),'hex')))fail('신뢰 백업 서명 확인');
  return transact(async tx=>{await master(tx,owner);if(!await tx.doc('groups/'+id(payload.groupId)))fail('대상 그룹 없음');if(await tx.doc('tripDeletionJobs/'+target)||await tx.doc('trips/'+target)||await tx.doc('planVNextTrips/'+target))fail('대상 여행 중복');
   const rows=payload.records.map(r=>{const f=structuredClone(r.fields);if(r.path==='trips'){f.status={stringValue:'여행완료'};f.archived={booleanValue:false};f.shareEpoch={integerValue:'0'};if(freshOnly){f.freshEpoch={stringValue:randomUUID()};f.scheduleRevision={integerValue:'0'};}}if(r.path==='planVNextTrips')f.closed={booleanValue:true};
    return {path:targetPath(target,r.path),fields:f};});
   // Preserve all captured raw records separately from the intentional locked root state.
   rows.push({path:'planVNextTrips/'+target+'/restoreMeta/source',fields:wire({sourceTripId:source,sourceDigest:await sha(payload),sourceStatus:fields(payload.records.find(r=>r.path==='trips').fields).status,locked:true,excludes:payload.excludes})});
   if(transport){
    const path='groupGuards/'+id(payload.groupId),raw=await tx.doc(path);
    if(raw){const d=fields(raw),k='t_'+target,epoch=fields(rows.find(r=>r.path==='trips/'+target)?.fields??{}).freshEpoch;
     if(d.ready!==true||d.version!==1||['revision','memberRefCount','tripRefCount'].some(n=>!Number.isSafeInteger(d[n])||d[n]<0||d[n]>=2147483647)||!epoch||await tx.doc(path+'/links/'+k))fail('복원 대상 그룹 원장 확인');
     rows.push({path:path+'/links/'+k,fields:wire({kind:'trip',target,memberId:'',epoch,state:'bound'})},{path,updateGuard:true,fields:wire({...d,tripRefCount:d.tripRefCount+1,revision:d.revision+1,lastLease:k,lastKind:'trip',lastDelta:1})});
    }
   }
   if(replayProtection){const digest=await sha(payload),receipt='freshRestoreReceipts/'+digest;if(await tx.doc(receipt))fail('이미 복원한 신뢰 백업');rows.push({path:receipt,fields:wire({sourceTripId:source,targetTripId:target,ownerUid:owner,sourceDigest:digest})});}
   await tx.commit(rows);return {tripId:target,records:rows.length,locked:true,committed:true};});
 }
 // Existing legacy formats retain their original strict validation and member mapping; no inferred conversion to vNext.
 async function restoreLegacy({archive,targetTripId,masterUid,groupId,memberIds,confirmation}){const target=id(targetTripId),owner=id(masterUid);if(freshOnly||!reserved.has(target)||confirmation!=='RESTORE_LEGACY_LOCKED')fail('구형 새 여행 확인');
  const plan=planFullRestore(archive,{targetTripId:target,groupId:id(groupId),memberIds});if(archive.schema>=4&&(archive.baseSchema??archive.schema)===4)await verifyArchivedClosure(archive.records);
  return transact(async tx=>{await master(tx,owner);if(!await tx.doc('groups/'+groupId)||await tx.doc('tripDeletionJobs/'+target)||await tx.doc('trips/'+target)||await tx.doc('planVNextTrips/'+target))fail('대상 그룹 또는 여행 확인');
   // Actual current roster membership is rechecked, no caller-only authorization.
   const roster=await tx.list('','members');const valid=new Set(roster.map(x=>fields(x.fields)).filter(x=>x.active===true&&(x.groupId===groupId||x.groupIds?.includes(groupId))).map(x=>x.memberId));if(memberIds.some(x=>!valid.has(x)))fail('현재 회원 매핑 확인');
   const rows=[{path:'trips/'+target,fields:wire({...plan.root,status:'여행완료',archived:false,shareEpoch:0})},...plan.writes.map(w=>({path:w.path.join('/'),fields:wire(w.data)}))];await tx.commit(rows);return {tripId:target,records:rows.length,locked:true,committed:true,legacyOnly:true};});
 }
 return Object.freeze({reserveTarget,exportSnapshot,restoreSnapshot,restoreLegacy});
}
