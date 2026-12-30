// Node-only trusted LOCAL TEST service. No browser imports, credentials, production endpoint,
// or caller-provided UID. Admin fixture connection is supplied only by rules-unit-testing.
import {createHash} from 'node:crypto';
import {assertPlanIsolation,PLAN_SCHEMA} from './plan-vnext-store.mjs';
import {readLocalTripInventory} from './plan-vnext-inventory-local.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const check=(ok,msg='이관 검증 실패')=>{if(!ok)throw Error(msg);};
const id=v=>{check(typeof v==='string'&&/^[-_a-zA-Z0-9]{1,80}$/.test(v),'ID 확인');return v;};
function ordered(v){
 if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return v;
 if(v&&typeof v.toMillis==='function'&&Number.isInteger(v.seconds)&&Number.isInteger(v.nanoseconds))return {$timestamp:[v.seconds,v.nanoseconds]};
 if(Array.isArray(v))return v.map(ordered);
 if(v&&Object.getPrototypeOf(v)===Object.prototype)return Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])]));
 throw Error('미지원 원본 자료 형식');
}
const digest=v=>hash(JSON.stringify(ordered(v)));
const publicCollections=new Set(['destinations','visits','schedules','expenses','segmentServices','segmentWaypoints','segmentWaypointNotes','segmentExpenseLinks','segmentServiceSummaries','segmentBookingSummaries']);
// Metadata-only dry run, NOT a projection of private/finance/media data.
// Unknown, nested, shared, private or historical rows must be handled by a later audited mapper.
export function buildMigrationManifest(t,root,rows){
 id(t);check(root&&rows.length<=200,'원본/한도 확인');
 const entries=[],paths=new Set(),targets=new Set();
 for(const {path,data} of rows){
  const p=path.split('/');check(p.length===4&&p[0]==='trips'&&p[1]===t&&publicCollections.has(p[2]),'미분류·개인·외부 경로 차단');
  id(p[3]);check(!paths.has(path)&&data&&typeof data==='object','원본 경로 중복/누락');paths.add(path);
  const targetId='m_'+hash(path).slice(0,48);check(!targets.has(targetId),'대상 ID 충돌');targets.add(targetId);
  entries.push({sourcePath:path,sourceId:p[3],sourceDigest:digest(data),targetId,sourceKind:p[2]});
 }
 entries.sort((a,b)=>a.sourcePath.localeCompare(b.sourcePath));
 const result={tripId:t,rootDigest:digest(root),sourceCount:entries.length,entries,requiresExplicitMapping:entries.length>0||!!root.route,metadataOnly:true};
 return {...result,manifestDigest:digest(result)};
}
export function createLocalMigrationFixture({db,f}){
 assertPlanIsolation(f);check(process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8787','로컬 테스트 전용');
 const ref=(...p)=>db.doc(f,...p),value=s=>s.exists()?s.data():null;
 const read=async p=>value(await db.getDocFromServer(p));
 const refs=t=>({a:ref('planAuthorities',t),r:ref('trips',t),c:ref('planVNextTrips',t),s:ref('planMigrationStages',t),master:ref('system','master'),restore:ref('restoreJobs',t),del:ref('tripDeletionJobs',t)});
 async function inspect(t){
  id(t);const q=refs(t),a=await read(q.a),m=await read(q.master);
  check(a&&['FROZEN','STAGED_VERIFIED'].includes(a.state)&&a.actor===m?.uid,'현재 인증 freeze 및 마스터 확인');
  const inventory=await readLocalTripInventory(t,m.uid);
  check(!inventory.missingParents||inventory.linked.filter(x=>!x.exists).every(x=>['planVNextTrips/'+t,'restoreJobs/'+t,'tripDeletionJobs/'+t].includes(x.path)),'누락 부모 확인');
  const rows=inventory.linked.filter(x=>x.exists&&x.path!=='trips/'+t);
  check(rows.length<=200,'이관 자료 200개 한도');
  // Reject unknown/private paths BEFORE reading data. Do not broaden master data access.
  for(const x of rows){const p=x.path.split('/');check(p.length===4&&p[0]==='trips'&&p[1]===t&&publicCollections.has(p[2]),'미분류·개인·공유·기존 canonical 자료 차단');}
  return {q,a,paths:rows.map(x=>x.path).sort()};
 }
 async function snapshot(tx,t,ctx){
  const {q,a,paths}=ctx;
  const [current,root,canonical,stage,master,restore,del,...rows]=await Promise.all([q.a,q.r,q.c,q.s,q.master,q.restore,q.del,...paths.map(x=>ref(...x.split('/')))].map(p=>tx.get(p)));
  const state=value(current),r=value(root),s=value(stage);
  check(state&&digest(state)===digest(a)&&state.actor===value(master)?.uid&&r&&!canonical.exists()&&!restore.exists()&&!del.exists(),'동시 변경 또는 이관 차단');
  check(r.g3Frozen===true,'동결 상태 불일치');const {g3Frozen,...originalRoot}=r;
  const manifest=buildMigrationManifest(t,originalRoot,rows.map((x,i)=>({path:paths[i],data:value(x)})));
  return {state,r,s,manifest};
 }
 async function dryRun(t){const c=await inspect(t);return db.runTransaction(f,async tx=>(await snapshot(tx,t,c)).manifest);}
 async function stage(t,expectedDigest){
  const c=await inspect(t);return db.runTransaction(f,async tx=>{
   const {state,s,manifest}=await snapshot(tx,t,c);check(manifest.manifestDigest===expectedDigest,'원본 변경 또는 검증 digest 불일치');
   if(s){const {op,epoch,...stored}=s;check(state.state==='STAGED_VERIFIED'&&s.manifestDigest===expectedDigest&&op===state.op&&epoch===state.epoch&&digest(stored)===digest(manifest),'다른 작업 receipt 충돌');return {replayed:true,manifest};}
   check(state.state==='FROZEN','freeze 필요');
   tx.set(c.q.s,{...manifest,op:state.op,epoch:state.epoch});
   tx.update(c.q.a,{state:'STAGED_VERIFIED',manifestDigest:expectedDigest});
   return {replayed:false,manifest};
  });
 }
 async function activateEmptyFixture(t,expectedDigest){
  // Explicit synthetic empty/new bootstrap only. No existing payload migration or production transition.
  const q=refs(id(t)),prior=await read(q.a);
  if(prior?.state==='CANONICAL')return db.runTransaction(f,async tx=>{
   const [a,r,s,m]=await Promise.all([q.a,q.c,q.s,q.master].map(p=>tx.get(p)));
   const v=value(a),root=value(r),stage=value(s);
   check(v?.state==='CANONICAL'&&v.manifestDigest===expectedDigest&&stage?.manifestDigest===expectedDigest&&stage.op===v.op&&stage.epoch===v.epoch&&v.actor===value(m)?.uid&&root?.schema===PLAN_SCHEMA,'활성화 receipt 불일치');
   return {...root,replayed:true};
  });
  const c=await inspect(t);return db.runTransaction(f,async tx=>{
   const {state,s,manifest}=await snapshot(tx,t,c);
   const {op,epoch,...stored}=s??{};
   check(digest(stored)===digest(manifest),'stage 내용 불일치');
   check(state.state==='STAGED_VERIFIED'&&s?.manifestDigest===expectedDigest&&state.manifestDigest===expectedDigest&&manifest.manifestDigest===expectedDigest&&s.op===state.op&&s.epoch===state.epoch,'검증 receipt 불일치');
   check(!manifest.requiresExplicitMapping&&manifest.sourceCount===0,'실제 데이터 이관 및 canonical mapping 미구현 · 전환 금지');
   const next={schema:PLAN_SCHEMA,rev:0,op:'bootstrap_'+state.op.slice(0,60),closed:false};
   tx.set(c.q.c,next);tx.update(c.q.a,{state:'CANONICAL'});return next;
  });
 }
 async function rollback(t){
  id(t);const q=refs(t),a=await read(q.a),m=await read(q.master);
  check(a&&['FROZEN','STAGED_VERIFIED'].includes(a.state)&&a.actor===m?.uid,'전환 후 rollback 금지');
  // Unknown/private *source* paths must not trap a frozen legacy trip. No source is read
  // or written; any existing canonical path, even an orphan, blocks rollback.
  const inv=await readLocalTripInventory(t,m.uid);
  check(!inv.linked.some(x=>x.exists&&(x.path==='planVNextTrips/'+t||x.path.startsWith('planVNextTrips/'+t+'/'))),'canonical 자료 존재 · rollback 금지');
  return db.runTransaction(f,async tx=>{
   const [state,root,canonical,stage,master,restore,del]=await Promise.all([q.a,q.r,q.c,q.s,q.master,q.restore,q.del].map(p=>tx.get(p)));
   const v=value(state),s=value(stage);
   check(v&&digest(v)===digest(a)&&v.actor===value(master)?.uid&&root.exists()&&!canonical.exists()&&!restore.exists()&&!del.exists(),'rollback 상태 변경');
   check(!s||s.op===v.op&&s.epoch===v.epoch,'receipt 불일치');
   check(value(root).g3Frozen===true,'동결 상태 불일치');if(s)tx.delete(q.s);tx.update(q.r,{g3Frozen:db.deleteField()});tx.set(q.a,{state:'LEGACY',epoch:v.epoch+1,actor:v.actor,op:v.op});return {rolledBack:true};
  });
 }
 return Object.freeze({dryRun,stage,activateEmptyFixture,rollback});
}
