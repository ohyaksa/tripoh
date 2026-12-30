import {checkedTransport} from './plan-trusted-transport.mjs';
// Local trusted tool only; NOT imported by production or browser code.
// Firestore Emulator "owner" is an emulator-only authorization value.
// No production URL, configuration, cloud credential, or project selection.
import {request as httpRequest} from 'node:http';
import {createHash} from 'node:crypto';
import {prepareIsolatedClosureProof,buildClosureProof} from './plan-vnext-closure.mjs';
const projectId='demo-tripoh-g2-003',host='127.0.0.1:8787';
const database='projects/'+projectId+'/databases/(default)',base='http://'+host+'/v1/'+database;
const safeId=x=>{if(typeof x!=='string'||!/^[-_A-Za-z0-9]{1,80}$/.test(x))throw Error('ID 확인');return x};
const unpack=v=>{if('nullValue'in v)return null;if('stringValue'in v)return v.stringValue;if('booleanValue'in v)return v.booleanValue;if('integerValue'in v){const n=Number(v.integerValue);if(!Number.isSafeInteger(n))throw Error('정수 범위');return n}if('doubleValue'in v)return v.doubleValue;if('timestampValue'in v)return v.timestampValue;if('arrayValue'in v)return (v.arrayValue.values??[]).map(unpack);if('mapValue'in v)return fields(v.mapValue.fields);throw Error('지원하지 않는 자료 형식')};
const fields=(v={})=>Object.fromEntries(Object.entries(v).map(([k,x])=>[k,unpack(x)]));
const pack=v=>{if(v===null)return {nullValue:null};if(typeof v==='string')return {stringValue:v};if(typeof v==='boolean')return {booleanValue:v};if(Number.isSafeInteger(v))return {integerValue:String(v)};if(Array.isArray(v))return {arrayValue:{values:v.map(pack)}};if(v&&typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,pack(x)]))}};throw Error('지원하지 않는 출력 형식')};
// Direct local HTTP avoids environment proxy handling and external redirects.
function localFetch(url,options){
 const u=new URL(url);if(u.protocol!=='http:'||u.host!==host||!u.pathname.startsWith('/v1/'+database+'/'))throw Error('격리 주소 확인');
 return new Promise((resolve,reject)=>{
  const req=httpRequest({hostname:'127.0.0.1',port:8787,path:u.pathname+u.search,method:options.method,headers:options.headers,signal:options.signal},res=>{
   const chunks=[];res.on('data',x=>chunks.push(x));res.on('error',reject);res.on('end',()=>resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,json:async()=>{const body=Buffer.concat(chunks).toString('utf8');return body?JSON.parse(body):{};}}));
  });
  req.on('error',reject);if(options.body!==undefined)req.end(options.body);else req.end();
 });
}
export function createLocalClosureAdapter({fetchImpl=localFetch,freshEpoch=null,operatorMode=false}={}){
 return createClosureAdapter({fetchImpl,freshEpoch,operatorMode});
}
export function createTrustedClosureAdapter(t,epoch){
 checkedTransport(t);if(!/^[0-9a-f-]{36}$/.test(epoch??''))throw Error('신규 세대 확인');
 const a=createClosureAdapter({freshEpoch:epoch,operatorMode:true,trusted:t});return Object.freeze({provisionRoster:(trip,uid,participants,treasurer)=>a.transaction(tx=>tx.createRoster(trip,uid,participants,treasurer)),closeSettlement:(trip,uid,op,rev)=>a.transaction(tx=>tx.closeAtomically(trip,uid,op,rev))});
}
function createClosureAdapter({fetchImpl=localFetch,freshEpoch=null,operatorMode=false,trusted=null}){
 const projectId=trusted?trusted.marker.projectId:'demo-tripoh-g2-003',database=trusted?trusted.database:'projects/'+projectId+'/databases/(default)',generationId=trusted?trusted.marker.generation:'g3-010-fresh';
 if(!trusted&&(process.env.FIRESTORE_EMULATOR_HOST!==host||operatorMode&&(!/^[0-9a-f-]{36}$/.test(freshEpoch??'')||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')))throw Error('격리 신뢰 검증기만 허용');
 async function call(path,body,optional=false){
  if(trusted)return trusted.call(path,body,optional);
  // All calls are fixed-host local HTTP, with redirects forbidden.
  let r;try{r=await fetchImpl(base+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});}catch(e){throw Error('격리 HTTP 단계 '+path.split('?')[0],{cause:e});}
  if(optional&&r.status===404)return null;
  if(!r.ok)throw Error('격리 검증 저장소 오류 '+r.status);
  return r.json();
 }
 return {projectId,host,transaction:async fn=>{
  const {transaction}=await call('/documents:beginTransaction',{options:{readWrite:{}}});
  if(typeof transaction!=='string'||!transaction)throw Error('격리 트랜잭션 시작 실패');
  let writes=[],expectedWrites=1;
  async function doc(path){const a=await call('/documents:batchGet',{transaction,documents:[database+'/documents/'+path]});if(!Array.isArray(a))throw Error('원본 문서 응답 확인');const x=a.find(v=>v.found);return x?fields(x.found.fields):null;}
  async function query(path,collection,limit){const a=await call('/documents'+(path?'/'+path:'')+':runQuery',{transaction,structuredQuery:{from:[{collectionId:collection}],...(limit?{limit}: {})}});if(!Array.isArray(a))throw Error('원본 조회 확인');return a.filter(x=>x.document).map(x=>[x.document.name.split('/').at(-1),fields(x.document.fields)]);}
  async function generation(){if(!operatorMode)return;const g=await doc('system/freshGeneration');if(g?.projectId!==projectId||g.databaseId!=='(default)'||g.generation!==generationId||g.schema!=='tripoh-plan-v2')throw Error('신규 DB 세대 확인');}
  const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
  const eq=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
  async function verifyReceiptLedger(t,root,items){
   // Initial root revision zero; each normal canonical operation writes the
   // immutable receipt and touched items atomically. Reconstruct latest image
   // and require exact equality, refusing stale/unexplained/admin-injected rows.
   if(!Number.isSafeInteger(root?.rev)||root.rev<0||root.rev>3000)throw Error('정산 검증 작업 수 한도');
   const ops=await query('planVNextTrips/'+t,'ops',3001);
   if(ops.length!==root.rev)throw Error('원본 작업 이력 누락');
   const replay=Object.create(null);let previous='fresh';
   ops.sort((a,b)=>a[1].rev-b[1].rev);let index=0;
   for(const [o,c] of ops){
    const n=++index;
    if(c.rev!==n||c.expected!==n-1||!Array.isArray(c.ids)||!c.ids.length||new Set(c.ids).size!==c.ids.length||!c.items||Object.keys(c.items).length!==c.ids.length||!c.ids.every(i=>Object.hasOwn(c.items,i)&&c.items[i].rev===n&&c.items[i].op===o))throw Error('원본 작업 이력 불일치');
    for(const i of c.ids)replay[i]=c.items[i];previous=o;
   }
   if(root.op!==previous||!eq(replay,items))throw Error('현재 원본과 작업 이력 불일치');
  }
  async function rosterAuthority(trip,masterUid,participants,treasurerId){
  await generation();const t=safeId(trip),p='planVNextTrips/'+t,legacy=await doc('trips/'+t),root=await doc(p),master=await doc('system/master');
  if(freshEpoch!==null&&(!/^[0-9a-f-]{36}$/.test(freshEpoch)||legacy?.freshEpoch!==freshEpoch))throw Error('신규 세대 확인');
  if(master?.uid!==masterUid||!legacy||!root||root.closed||legacy.archived||legacy.status==='여행완료'||await doc('tripDeletionJobs/'+t))throw Error('현재 마스터 및 여행 상태 확인');
  const group=await doc('groups/'+safeId(legacy.groupId));if(!group||!Array.isArray(participants)||participants.length!==legacy.people||participants.length>40||!participants.length||new Set(participants).size!==participants.length)throw Error('실제 참가자 명단 확인');
  const entries=await query('','members');const members=entries.map(([,x])=>x).filter(x=>x.active===true&&(x.groupId===legacy.groupId||x.groupIds?.includes(legacy.groupId)));
  const eligible=x=>x==='master'?group.masterParticipates===true:typeof x==='string'&&/^[a-f0-9]{48}$/.test(x)&&members.filter(m=>m.memberId===x).length===1;
  if(participants.some(x=>!eligible(x))||typeof treasurerId!=='string'||treasurerId!==''&&treasurerId!=='master'&&!eligible(treasurerId))throw Error('활성 그룹 참가자/총무 확인');
  if(operatorMode){
   const ids=[...new Set([...participants,...(treasurerId?[treasurerId]:[])])],emails={},uids=new Set();
   for(const i of ids){
    if(i==='master'){if(participants.includes(i)&&group.masterParticipates!==true||uids.has(masterUid))throw Error('마스터 참가 권한');emails[i]='-';uids.add(masterUid);continue;}
    const m=entries.filter(([,x])=>x.active===true&&x.memberId===i&&typeof x.uid==='string'&&!!x.uid&&(x.groupId===legacy.groupId||x.groupIds?.includes(legacy.groupId)));
    if(m.length!==1||m[0][1].uid===masterUid||uids.has(m[0][1].uid))throw Error('활성 참가자 UID 중복 또는 미확인');
    emails[i]=m[0][0];uids.add(m[0][1].uid);
   }
   return {roster:{tripId:t,groupId:legacy.groupId,participants,treasurerId,revision:1,authorityVersion:3,masterUid},emails};
  }
  return {tripId:t,groupId:legacy.groupId,participants,treasurerId,revision:1,authorityVersion:1,masterUid};
 }
 const tx={
   readAll:async trip=>{const t=safeId(trip),p='planVNextTrips/'+t,l='trips/'+t;const root=await doc(p),legacy=await doc(l),roster=await doc(p+'/finance/roster');const items=Object.fromEntries(await query(p,'items',operatorMode?3001:undefined));if(operatorMode){
    if(Object.keys(items).length>3000)throw Error('정산 원본 자료 한도');
    if(![2,3].includes(roster?.authorityVersion))throw Error('신규 신뢰 참가자 명단 확인');
    const live=await rosterAuthority(t,roster.masterUid,roster.participants,roster.treasurerId),mapping=await doc(p+'/finance/rosterMembers');
    if(!eq(mapping?.emails,live.emails)||roster.groupId!==live.roster.groupId||roster.tripId!==t||roster.revision!==1)throw Error('현재 참가자 매핑 확인');
    await verifyReceiptLedger(t,root,items);
   }else if(roster?.authorityVersion===1)await rosterAuthority(t,roster.masterUid,roster.participants,roster.treasurerId);const operatingExpenseIds=[];for(const coll of ['expenses','accountingExpenses','accountingTransfers','accountingClassifications'])for(const [id] of await query(l,coll,1))operatingExpenseIds.push(coll+'/'+id);for(const k of ['settings','closure'])if(await doc(l+'/accounting/'+k))operatingExpenseIds.push('accounting/'+k);return {root,legacy,roster,items,operatingExpenseIds};},
   createRoster:async(trip,masterUid,participants,treasurerId)=>{
    const result=await rosterAuthority(trip,masterUid,participants,treasurerId),roster=operatorMode?result.roster:result,p='planVNextTrips/'+safeId(trip);
    if(await doc(p+'/finance/roster')||operatorMode&&await doc(p+'/finance/rosterMembers'))throw Error('기존 신뢰 명단 덮어쓰기 금지');
    const config=await doc(p+'/items/a_config');if(config&&(config.participants.length!==participants.length||participants.some(x=>!config.participants.includes(x))||config.treasurerId!==treasurerId))throw Error('기존 정산 참가자 불일치');
    writes.push({update:{name:database+'/documents/'+p+'/finance/roster',fields:Object.fromEntries(Object.entries(roster).map(([k,v])=>[k,pack(v)]))},currentDocument:{exists:false}});
    if(operatorMode){expectedWrites=2;writes.push({update:{name:database+'/documents/'+p+'/finance/rosterMembers',fields:{emails:pack(result.emails)}},currentDocument:{exists:false}});}
    return roster;
   },
   inspectMigration:async(trip,masterUid)=>{
    const t=safeId(trip),p='planVNextTrips/'+t,l='trips/'+t,master=await doc('system/master'),legacy=await doc(l),root=await doc(p);
    if(master?.uid!==masterUid||!legacy||!root||await doc('tripDeletionJobs/'+t))throw Error('현재 마스터/원본 여행 확인');
    expectedWrites=0;
    const items=await query(p,'items',401),expenses=await query(l,'expenses',401),ledger={};
    for(const c of ['accountingExpenses','accountingTransfers','accountingClassifications','accountingExpenseVoids','accountingTransferVoids','accountingClosureHistory'])ledger[c]=(await query(l,c,401)).length;
    for(const k of ['settings','closure'])ledger[k]=Number(!!await doc(l+'/accounting/'+k));
    if(items.length>=401||expenses.length>=401||Object.values(ledger).some(n=>n>=401))throw Error('이관 검토 문서 한도');
    const canon=Object.fromEntries(items),ordered=v=>Array.isArray(v)?v.map(ordered):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
    const entries=expenses.map(([id,e])=>{
     safeId(id);if(!Number.isSafeInteger(e.amount)||e.amount<0||e.amount>1e12)throw Error('원본 경비 금액 확인');
     const matches=['e_'+id,'x_'+id,id].filter(k=>Object.hasOwn(canon,k));
     return {sourceId:id,sourceDigest:createHash('sha256').update(JSON.stringify(ordered(e))).digest('hex'),candidateIds:[...new Set(matches)],requiresExplicitMapping:true};
    });
    // Never infer equal-value expenses as duplicates or copy the same amount.
    // Existing legacy accounting meaning/ownership/FX must be mapped explicitly.
    return {tripId:t,sourceRevision:root.rev,sourceCount:expenses.length,canonicalItems:items.length,ledger,entries,writeCount:0,readyForActivation:false,reason:'기존 경비·회계의 명시적 원본 ID 매핑 및 검증 필요'};
   },
   closeAtomically:async(trip,masterUid,op,expectedRevision)=>{
    const t=safeId(trip),o=safeId(op),prefix='planVNextTrips/'+t;
    if(await doc(prefix+'/ops/'+o)||await doc(prefix+'/closureProofs/'+o))throw Error('이미 사용한 정산 작업 ID');
    const data=await tx.readAll(t);
    if((operatorMode?![2,3].includes(data.roster?.authorityVersion):data.roster?.authorityVersion!==1)||data.roster.masterUid!==masterUid||data.root.rev!==expectedRevision)throw Error('현재 신뢰 명단/마스터/변경번호 확인');
    const proof=buildClosureProof({...data,tripId:t,opId:o}),rev=expectedRevision+1;
    const item={kind:'accountClosure',closed:true,sourceRevision:expectedRevision,snapshot:proof.snapshot,proofId:o,reason:'',rev,op:o};
    const receipt={actor:masterUid,expected:expectedRevision,rev,ids:['a_close'],items:{a_close:item},edits:{},mode:'write',original:'',before:{}};
    const w=(path,v,exists)=>({update:{name:database+'/documents/'+path,fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,pack(x)]))},currentDocument:{exists}});
    expectedWrites=4;
    writes.push(w(prefix,{...data.root,rev,op:o},true),w(prefix+'/items/a_close',item,!!data.items.a_close),w(prefix+'/ops/'+o,receipt,false),w(prefix+'/closureProofs/'+o,proof,false));
    return {operationId:o,revision:rev,closed:true};
   },
   createProof:async(trip,op,proof)=>{if(writes.length)throw Error('단일 증명만 기록');writes.push({update:{name:database+'/documents/planVNextTrips/'+safeId(trip)+'/closureProofs/'+safeId(op),fields:Object.fromEntries(Object.entries(proof).map(([k,v])=>[k,pack(v)]))},currentDocument:{exists:false}});}
  };
  try{const out=await fn(tx);if(writes.length!==expectedWrites)throw Error('정산 원자 저장 누락');if(expectedWrites===0)await call('/documents:rollback',{transaction});else await call('/documents:commit',{transaction,writes});return out;}
  catch(e){try{await call('/documents:rollback',{transaction});}catch{}throw e;}
 }};
}
export const verifyLocalClosure=(tripId,opId)=>prepareIsolatedClosureProof(createLocalClosureAdapter(),tripId,opId);

// Explicit selected participants only; never assumes every group member traveled.
export const provisionLocalRoster=({tripId,masterUid,participants,treasurerId=''})=>createLocalClosureAdapter().transaction(tx=>tx.createRoster(tripId,masterUid,participants,treasurerId));

// Dedicated local operator entry; root, immutable proof, item and receipt commit together.
export const closeLocalSettlement=({tripId,masterUid,opId,expectedRevision})=>createLocalClosureAdapter().transaction(tx=>tx.closeAtomically(tripId,masterUid,opId,expectedRevision));

export const inspectLocalMigration=({tripId,masterUid})=>createLocalClosureAdapter().transaction(tx=>tx.inspectMigration(tripId,masterUid));

// Fresh-only authority is explicitly epoch-bound; legacy helpers retained for historical tests.
export const provisionFreshLocalRoster=({tripId,masterUid,epoch,participants,treasurerId=''})=>{if(!/^[0-9a-f-]{36}$/.test(epoch??''))throw Error('신규 세대 확인');return createLocalClosureAdapter({freshEpoch:epoch}).transaction(tx=>tx.createRoster(tripId,masterUid,participants,treasurerId));};
export const closeFreshLocalSettlement=({tripId,masterUid,epoch,opId,expectedRevision})=>{if(!/^[0-9a-f-]{36}$/.test(epoch??''))throw Error('신규 세대 확인');return createLocalClosureAdapter({freshEpoch:epoch}).transaction(tx=>tx.closeAtomically(tripId,masterUid,opId,expectedRevision));};

// Explicit G3-011 A operator boundary; callers must authenticate independently.
export const provisionFreshOperatorRoster=({tripId,masterUid,epoch,participants,treasurerId=''})=>createLocalClosureAdapter({freshEpoch:epoch,operatorMode:true}).transaction(tx=>tx.createRoster(tripId,masterUid,participants,treasurerId));
export const closeFreshOperatorSettlement=({tripId,masterUid,epoch,opId,expectedRevision})=>createLocalClosureAdapter({freshEpoch:epoch,operatorMode:true}).transaction(tx=>tx.closeAtomically(tripId,masterUid,opId,expectedRevision));
