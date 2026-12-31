import {checkedTransport} from './plan-trusted-transport.mjs';
import {readTrustedTripInventory} from './plan-vnext-inventory-local.mjs';
// Isolated trusted authority only. Never imported in the browser or production adapter.
import {request} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readLocalTripInventory} from './plan-vnext-inventory-local.mjs';
const LOCAL_DB='projects/demo-tripoh-g2-003/databases/(default)';
const id=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(x))throw Error('ID 확인');return x;};
const token=()=>randomBytes(24).toString('hex');
const pack=v=>v===null?{nullValue:null}:typeof v==='string'?{stringValue:v}:typeof v==='boolean'?{booleanValue:v}:Number.isSafeInteger(v)?{integerValue:String(v)}:Array.isArray(v)?{arrayValue:{values:v.map(pack)}}:{mapValue:{fields:fields(v)}};
const fields=d=>Object.fromEntries(Object.entries(d).map(([k,v])=>[k,pack(v)]));
const unpack=v=>v.stringValue??v.booleanValue??(v.integerValue!==undefined?Number(v.integerValue):v.arrayValue?(v.arrayValue.values??[]).map(unpack):v.mapValue?data(v.mapValue.fields):null);
const data=d=>Object.fromEntries(Object.entries(d??{}).map(([k,v])=>[k,unpack(v)]));
function localCall(path,body){if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787')throw Error('격리 전용');return new Promise((resolve,reject)=>{const r=request({hostname:'127.0.0.1',port:8787,path:'/v1/'+LOCAL_DB+'/documents'+path,method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},signal:AbortSignal.timeout(20000)},res=>{let b='';res.on('data',c=>b+=c);res.on('end',()=>{try{if(res.statusCode>=300)throw Error('격리 서버 '+res.statusCode+' '+b.slice(0,180));resolve(JSON.parse(b||'{}'));}catch(e){reject(e);}})});r.on('error',reject);r.end(JSON.stringify(body));});}
function createAuthority(trusted=null){
 const DB=trusted?trusted.database:LOCAL_DB,name=p=>DB+'/documents/'+p;
 const marker=trusted?trusted.marker:{projectId:'demo-tripoh-g2-003',databaseId:'(default)',generation:'g3-010-fresh',schema:'tripoh-plan-v2'};
 const call=trusted?(p,b)=>trusted.call('/documents'+p,b):localCall;
 const inventory=trusted?(t,u,o)=>readTrustedTripInventory(trusted,t,u,o):readLocalTripInventory;
async function txrun(fn){const {transaction}=await call(':beginTransaction',{options:{readWrite:{}}});let done=false;const tx={getMany:async paths=>{const a=await call(':batchGet',{transaction,documents:paths.map(name)});return a.filter(x=>x.found).map(x=>x.found.name.slice((DB+'/documents/').length));},get:async p=>{const a=await call(':batchGet',{transaction,documents:[name(p)]});return a.find(x=>x.found)?.found??null;},list:async(p,c,where)=>{const a=await call((p?'/'+p:'')+':runQuery',{transaction,structuredQuery:{from:[{collectionId:c}],...(where?{where}:{}),limit:401}});const rows=a.filter(x=>x.document).map(x=>x.document);if(rows.length>400)throw Error('자료 한도');return rows;},commit:async writes=>{if(writes.length>400||Buffer.byteLength(JSON.stringify(writes))>7500000)throw Error('원자 처리 한도');await call(':commit',{transaction,writes});done=true;}};
try{return await fn(tx);}finally{if(!done)try{await call(':rollback',{transaction});}catch{}}}
const create=(p,d)=>({update:{name:name(p),fields:fields(d)},currentDocument:{exists:false}});
const set=(p,d)=>({update:{name:name(p),fields:fields(d)}});
const initialGroupGuard=(members=0,trips=0)=>({ready:true,version:1,memberRefCount:members,tripRefCount:trips,revision:0,lastLease:'',lastKind:'',lastDelta:0});
const validGuard=d=>d?.ready===true&&d.version===1&&['revision','memberRefCount','tripRefCount'].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0&&d[k]<2147483647);
async function boundTripRelease(tx,h,t){
 const g='groupGuards/'+id(h.groupId),guard=await tx.get(g);
 if(!guard)return [];// old groups: no client deletion
 const d=data(guard.fields);if(d.ready===false&&d.version===1)return []; // migration lock, no counts seeded
 const k='t_'+id(t),path=g+'/links/'+k,lease=await tx.get(path),v=data(lease?.fields);
 if(!validGuard(d)||d.tripRefCount<1||!lease||v.kind!=='trip'||v.target!==t||v.epoch!==h.freshEpoch||v.state!=='bound')throw Error('여행 연결 원장 불일치');
 return [{delete:name(path),currentDocument:{updateTime:lease.updateTime}},set(g,{...d,tripRefCount:d.tripRefCount-1,revision:d.revision+1,lastLease:k,lastKind:'trip',lastDelta:-1})];
}
async function auth(tx,t,u,epoch,{locked=false,strict=false,allowArchived=false}={}){id(t);id(u);const m=data((await tx.get('system/master'))?.fields),h=data((await tx.get('trips/'+t))?.fields),r=data((await tx.get('planVNextTrips/'+t))?.fields),j=await tx.get('tripDeletionJobs/'+t);if(strict){const g=data((await tx.get('system/freshGeneration'))?.fields);if(g.projectId!==marker.projectId||g.databaseId!==marker.databaseId||g.generation!==marker.generation||g.schema!==marker.schema)throw Error('신규 DB 세대 확인');}if(m.uid!==u||!/^[0-9a-f-]{36}$/.test(epoch??'')||h.freshEpoch!==epoch||(!allowArchived&&h.archived)||r.schema!=='tripoh-plan-v2'||(!locked&&j))throw Error('신규 여행/마스터/잠금 확인');return {h,r,j};}
async function publishFreshShare({tripId:t,masterUid:u,epoch,revision,photoIds=[],confirmation}){
 if(confirmation!=='PUBLISH_SELECTED_SHARE'||!Array.isArray(photoIds)||photoIds.length>20||new Set(photoIds).size!==photoIds.length)throw Error('공유 범위 확인');
 return txrun(async tx=>{const {h,r}=await auth(tx,t,u,epoch);if(r.rev!==revision)throw Error('최신 일정 확인');const rows=await tx.list('planVNextTrips/'+t,'items');const schedules=rows.map(x=>data(x.fields)).filter(x=>x.kind==='single').map(({row})=>({day:row.day,time:row.time,place:row.place,category:row.category,budget:0}));
 const k=token(),p='sharedTrips/'+k,keys=[],writes=[];for(const key of photoIds){if(!/^[a-f0-9]{48}$/.test(key))throw Error('사진 ID 확인');const doc=await tx.get('planVNextTrips/'+t+'/media/'+key);if(!doc)throw Error('선택 사진 없음');const d=data(doc.fields);keys.push(key);writes.push(create(p+'/publicPhotos/'+key,{image:d.image,width:d.width,height:d.height,caption:d.caption}));}
 const safe=Object.fromEntries(['name','region','start','end','scope'].map(k=>[k,h[k]]));const projection=create(p,{schema:2,active:true,trip:safe,schedules,expenses:[],notices:[],stats:{},photoKeys:keys});projection.update.fields.updatedAt={timestampValue:new Date().toISOString()};writes.unshift(create('shareRegistry/'+k,{tripId:t,epoch:h.shareEpoch??0,freshEpoch:epoch}),projection);await tx.commit(writes);return k;});
}
async function revokeFreshShare({tripId:t,masterUid:u,epoch,shareToken:k}){if(!/^[a-f0-9]{48}$/.test(k))throw Error('공유 ID 확인');return txrun(async tx=>{await auth(tx,t,u,epoch);const x=data((await tx.get('shareRegistry/'+k))?.fields);if(x.tripId!==t||x.freshEpoch!==epoch)throw Error('다른 공유');const p='sharedTrips/'+k,d=await tx.get(p);if(!d)throw Error('공유 없음');await tx.commit([{update:{name:name(p),fields:{...d.fields,active:{booleanValue:false}}}}]);return true;});}
const byTrip=t=>({fieldFilter:{field:{fieldPath:'tripId'},op:'EQUAL',value:{stringValue:t}}});
async function listFreshShares({tripId:t,masterUid:u,epoch}){return txrun(async tx=>{await auth(tx,t,u,epoch);const shares=[],invites=[];for(const r of await tx.list('','shareRegistry',byTrip(t))){const x=data(r.fields),key=r.name.split('/').at(-1);if(x.freshEpoch!==epoch)continue;const d=data((await tx.get('sharedTrips/'+key))?.fields);shares.push({key,active:d.active===true,photoCount:d.photoKeys?.length??0});}for(const r of await tx.list('','guestInvites',byTrip(t))){const x=data(r.fields);if(x.freshEpoch===epoch)invites.push({key:r.name.split('/').at(-1),name:x.name,active:x.active,accepted:!!r.fields.acceptedAt,shareToken:x.shareToken});}return {shares,invites};});}
async function listFreshParticipants({tripId:t,masterUid:u,epoch}){return txrun(async tx=>{const {h}=await auth(tx,t,u,epoch);const g=data((await tx.get('groups/'+id(h.groupId)))?.fields);const rows=[];if(g.masterParticipates===true)rows.push({id:'master',name:'마스터'});for(const r of await tx.list('','members')){const x=data(r.fields);if(x.active&&x.uid&&(x.groupId===h.groupId||x.groupIds?.includes(h.groupId)))rows.push({id:id(x.memberId),name:x.name});}if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('중복 회원 ID');return {people:h.people,rows};});}
async function listFreshDeletionJobs({masterUid:u,strict=false}){return txrun(async tx=>{if(data((await tx.get('system/master'))?.fields).uid!==u)throw Error('마스터만 가능');if(strict){const g=data((await tx.get('system/freshGeneration'))?.fields);if(g.projectId!==marker.projectId||g.databaseId!==marker.databaseId||g.generation!==marker.generation||g.schema!==marker.schema)throw Error('신규 DB 세대 확인');}const jobs=[];for(const r of await tx.list('','tripDeletionJobs')){const j=data(r.fields),t=r.name.split('/').at(-1);if(j.state!=='active'||j.ownerUid!==u)continue;const h=data((await tx.get('trips/'+t))?.fields);if(h.freshEpoch!==j.freshEpoch)continue;jobs.push({tripId:t,epoch:j.freshEpoch,name:h.name,deleted:j.deleted??0});}return jobs;});}
// Freeze first, delete descendants in bounded commits, retain both roots until final.
async function deleteFreshTrip({tripId:t,masterUid:u,epoch,tripName,confirmation,secondConfirmation},{batchSize=180,maxBatches=20,strict=false,authorize=null}={}){
 if(confirmation!=='DELETE_TRIP'||secondConfirmation!=='PERMANENT_DELETE'||!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>398||!Number.isSafeInteger(maxBatches)||maxBatches<1||maxBatches>30)throw Error('두 번 확인 및 삭제 한도');
 const recheck=async()=>{if(strict&&(typeof authorize!=='function'||await authorize()!==u))throw Error('현재 마스터 인증 확인');};await recheck();
 const job='tripDeletionJobs/'+id(t),roots=['trips/'+t,'planVNextTrips/'+t];
 const guardJob=async tx=>{const {h,j}=await auth(tx,t,u,epoch,{locked:true,strict,allowArchived:strict});const d=data(j?.fields);if(h.name!==tripName||d.ownerUid!==u||d.freshEpoch!==epoch||d.state!=='active')throw Error('삭제 잠금 확인');return d;};
 if(strict){await txrun(async tx=>{const {h}=await auth(tx,t,u,epoch,{locked:true,strict,allowArchived:true});if(h.name!==tripName)throw Error('여행 이름 불일치');});await inventory(t,u,{limit:3000});}
 await recheck();await txrun(async tx=>{const {h,j}=await auth(tx,t,u,epoch,{locked:true,strict,allowArchived:strict});if(h.name!==tripName)throw Error('여행 이름 불일치');if(j){await guardJob(tx);return;}await tx.commit([create(job,{ownerUid:u,freshEpoch:epoch,state:'active',deleted:0})]);});
 for(let n=0;n<maxBatches;n++){
  await recheck();const inv=await inventory(t,u,{limit:3000});const paths=inv.linked.filter(r=>r.exists&&r.path!==job&&!roots.includes(r.path)).map(r=>r.path);
  // Registry roots are the only discovery anchors for linked share snapshots. Keep until all shared docs gone.
  const registryRoot=p=>/^shareRegistry\/[a-f0-9]{48}$/.test(p);paths.sort((a,b)=>Number(registryRoot(a))-Number(registryRoot(b)));
  await recheck();if(!paths.length)return txrun(async tx=>{const j=await guardJob(tx),h=data((await tx.get(roots[0]))?.fields),release=await boundTripRelease(tx,h,t);await tx.commit([...roots.map(p=>({delete:name(p)})),set(job,{ownerUid:u,state:'done',deleted:(j.deleted??0)+2}),...release]);return {deleted:(j.deleted??0)+2,locked:true,done:true};});
  const part=paths.slice(0,batchSize);
  await txrun(async tx=>{const j=await guardJob(tx);const actual=await tx.getMany(part);if(actual.some(p=>!part.includes(p)))throw Error('삭제 경로 확인');await tx.commit([...actual.map(p=>({delete:name(p)})),set(job,{...j,deleted:(j.deleted??0)+actual.length})]);});
 }
 return {done:false,locked:true,retry:true};
}

// Group documents have no client-delete permission. The trusted transaction
// checks every authoritative root, including inactive and pending identities.
// Existing client member/trip writes require the referenced group to exist;
// trusted restore reads that group in its own transaction. No cascade.
async function checkGroupRootMetadata(){
 const allowed=['system','groups','members','trips','planVNextTrips','shareRegistry','guestInvites','sharedTrips','tripDeletionJobs','restoreJobs','freshRestoreReceipts','groupGuards','groupRetired'];
 const top=await call(':listCollectionIds',{pageSize:100});if(!top||top.nextPageToken||(top.collectionIds??[]).some(c=>!allowed.includes(c)))throw Error('미분류 루트 자료');
 // Detect missing parent documents with surviving descendants before root queries.
 for(const c of allowed){
  let token='',count=0;const seen=new Set();
  do{const params=new URLSearchParams({pageSize:'100',showMissing:'true','mask.fieldPaths':'__name__'});if(token)params.set('pageToken',token);
   const result=await call('/'+c+'?'+params);const docs=result?.documents??[];
   if(!Array.isArray(docs)||docs.some(d=>!d.createTime&&!d.updateTime)|| (count+=docs.length)>400)throw Error('연결 미확인 하위 자료 또는 조회 한도');
   token=result?.nextPageToken??'';if(token&&seen.has(token))throw Error('조회 반복');seen.add(token);
  }while(token);
 }
 }
async function initializeGroupGuard({groupId:g,groupName,masterUid:u,generation,confirmation}){
 if(!trusted||! /^[a-f0-9]{48}$/.test(g??'')||typeof groupName!=='string'||!groupName.trim()||groupName.length>80||generation!==marker.generation||confirmation!=='INITIALIZE_GROUP_GUARD')throw Error('그룹 연결 원장 초기화 확인');
 id(u);const p='groups/'+g,gp='groupGuards/'+g;
 const identity=async tx=>{const m=data((await tx.get('system/master'))?.fields),mk=data((await tx.get('system/freshGeneration'))?.fields),target=await tx.get(p);
  if(m.uid!==u||mk.projectId!==marker.projectId||mk.databaseId!==marker.databaseId||mk.generation!==marker.generation||mk.schema!==marker.schema||!target||data(target.fields).name!==groupName||await tx.get('groupRetired/'+g))throw Error('그룹·마스터·세대 불일치');};
 // Before locking, verify no unknown descendants on either root. Known links may exist only after completed initialization.
 const cols=await call('/'+p+':listCollectionIds',{pageSize:1});if(!cols||cols.nextPageToken||(cols.collectionIds??[]).length)throw Error('그룹 하위 자료 확인');
 await txrun(async tx=>{await identity(tx);const existing=await tx.get(gp);
  if(existing){const d=data(existing.fields);if(d.ready===true)throw Error('이미 초기화된 원장');if(d.ready!==false||d.version!==1)throw Error('원장 잠금 불일치');return;}
  await tx.commit([create(gp,{ready:false,version:1})]);});
 // No new client associations can be made to the group while the guard is locked.
 await checkGroupRootMetadata();
 const children=await call('/'+gp+':listCollectionIds',{pageSize:100});if(!children||children.nextPageToken||(children.collectionIds??[]).length)throw Error('알 수 없는 원장 하위 자료');
 return txrun(async tx=>{
  await identity(tx);const guard=await tx.get(gp),lock=data(guard?.fields);if(lock.ready!==false||lock.version!==1)throw Error('원장 잠금 확인');
  const rootId=(x,c)=>{const pre=name(c)+'/';if(!x.name.startsWith(pre))throw Error('조회 경로 불일치');return id(x.name.slice(pre.length));};
  const groups=await tx.list('','groups'),groupIds=new Set(groups.map(x=>rootId(x,'groups')));
  const members=await tx.list('','members'),trips=await tx.list('','trips'),plans=await tx.list('','planVNextTrips');
  const tripIds=new Set(trips.map(x=>rootId(x,'trips'))),planIds=new Set(plans.map(x=>rootId(x,'planVNextTrips')));
  if(trips.some(x=>!planIds.has(rootId(x,'trips')))||plans.some(x=>!tripIds.has(rootId(x,'planVNextTrips'))||data(x.fields).schema!=='tripoh-plan-v2'))throw Error('연결 미확인 여행 원본');
  const shares=await tx.list('','shareRegistry'),invites=await tx.list('','guestInvites'),pub=await tx.list('','sharedTrips'),jobs=await tx.list('','tripDeletionJobs'),restore=await tx.list('','restoreJobs');
  if([...shares,...invites].some(x=>!tripIds.has(data(x.fields).tripId)))throw Error('연결 미확인 공유 또는 게스트');
  const shareIds=new Set(shares.map(x=>rootId(x,'shareRegistry')));if(pub.some(x=>!shareIds.has(rootId(x,'sharedTrips'))))throw Error('공유 원본 불일치');
  if(jobs.some(x=>data(x.fields).state!=='done')||restore.length)throw Error('미완료 삭제 또는 복원 작업');
  const rows=[],keys=new Set();let mc=0,tc=0;
  function add(k,v){if(keys.has(k))throw Error('연결 ID 중복');keys.add(k);rows.push(create(gp+'/links/'+k,v));}
  for(const x of members){const v=data(x.fields),email=x.name.slice((name('members')+'/').length),ids=v.groupIds??(v.groupId?[v.groupId]:[]);
   if(x.name!==name('members')+'/'+email||v.email!==email||typeof email!=='string'||email!==email.toLowerCase()||email.length>254||!email.includes('@')||email.includes('/')||typeof v.active!=='boolean'||! /^[a-f0-9]{48}$/.test(v.memberId??'')||!Array.isArray(ids)||ids.length>8||new Set(ids).size!==ids.length||ids.some(i=>!groupIds.has(i))||!(ids.includes(v.groupId)||ids.length===0&&v.groupId===''&&v.active===false))throw Error('회원 연결 불일치');
   if(ids.includes(g)){add('m_'+v.memberId,{kind:'member',target:email,memberId:v.memberId,epoch:'',state:'bound'});mc++;}
  }
  for(const x of trips){const v=data(x.fields),t=rootId(x,'trips');if(!groupIds.has(v.groupId)||! /^[0-9a-f-]{36}$/.test(v.freshEpoch??''))throw Error('여행 연결 불일치');if(v.groupId===g){add('t_'+t,{kind:'trip',target:t,memberId:'',epoch:v.freshEpoch,state:'bound'});tc++;}}
  if(rows.length>399)throw Error('원장 초기화 한도');
  await tx.commit([...rows,set(gp,initialGroupGuard(mc,tc))]);return {initialized:true,groupId:g,members:mc,trips:tc};
 });
}
async function deleteFreshGroup({groupId:g,groupName,masterUid:u,generation,confirmation,secondConfirmation}){
 if(!trusted||! /^[a-f0-9]{48}$/.test(g??'')||typeof groupName!=='string'||!groupName.trim()||groupName.length>80||generation!==marker.generation||confirmation!=='DELETE_GROUP'||secondConfirmation!=='PERMANENT_DELETE')throw Error('그룹 삭제 대상·세대·확인');
 id(u);const path='groups/'+g;
 // No supported writer may create group descendants. Refuse even an unknown
 // subcollection rather than deleting a parent and stranding it.
 const cols=await call('/'+path+':listCollectionIds',{pageSize:1});
 if(!cols||cols.nextPageToken||(cols.collectionIds??[]).length)throw Error('그룹 하위 자료 확인');
 await checkGroupRootMetadata();
 return txrun(async tx=>{
  const m=data((await tx.get('system/master'))?.fields),mk=data((await tx.get('system/freshGeneration'))?.fields),target=await tx.get(path);
  if(m.uid!==u||mk.projectId!==marker.projectId||mk.databaseId!==marker.databaseId||mk.generation!==marker.generation||mk.schema!==marker.schema||!target||data(target.fields).name!==groupName)throw Error('그룹·마스터·세대 불일치');
  const gd=data(target.fields),reps=gd.representativeMemberIds??(gd.representativeMemberId?[gd.representativeMemberId]:[]);
  if(gd.masterParticipates===true||!Array.isArray(reps)||reps.length)throw Error('그룹대표·마스터 참여를 먼저 해제하세요.');
  const rootId=(x,c)=>{const pre=name(c)+'/';if(!x.name.startsWith(pre))throw Error('조회 경로 불일치');return id(x.name.slice(pre.length));};
  const members=await tx.list('','members'),trips=await tx.list('','trips');
  if(members.some(x=>{const v=data(x.fields);return typeof v.groupId!=='string'||v.groupIds!==undefined&&!Array.isArray(v.groupIds)||v.groupId===g||Array.isArray(v.groupIds)&&v.groupIds.includes(g);}))throw Error('연결 회원이 남아 있습니다.');
  if(trips.some(x=>{const v=data(x.fields);return typeof v.groupId!=='string'||v.groupId===g;}))throw Error('연결 여행이 남아 있습니다.');
  const tripIds=new Set(trips.map(x=>rootId(x,'trips')));
  // Orphan canonical roots or unfinished work without a trip cannot be
  // assigned to a different group with confidence; fail closed.
  const plans=await tx.list('','planVNextTrips');
  if(plans.some(x=>!tripIds.has(rootId(x,'planVNextTrips'))))throw Error('연결 미확인 여행 원본');
  const shares=await tx.list('','shareRegistry'),invites=await tx.list('','guestInvites'),pub=await tx.list('','sharedTrips');
  if([...shares,...invites].some(x=>!tripIds.has(data(x.fields).tripId)))throw Error('연결 미확인 공유 또는 게스트');
  const shareIds=new Set(shares.map(x=>rootId(x,'shareRegistry')));
  if(pub.some(x=>!shareIds.has(rootId(x,'sharedTrips'))))throw Error('연결 미확인 공유 원본');
  const jobs=await tx.list('','tripDeletionJobs'),restore=await tx.list('','restoreJobs');
  if(jobs.some(x=>data(x.fields).state!=='done'&&!tripIds.has(rootId(x,'tripDeletionJobs')))||restore.some(x=>!tripIds.has(rootId(x,'restoreJobs'))))throw Error('미완료 삭제 또는 복원 작업');
  if([...plans,...shares,...invites,...pub,...jobs,...restore].some(x=>data(x.fields).groupId===g))throw Error('그룹 관련 잔여 자료');
  const guard=await tx.get('groupGuards/'+g);if(guard)throw Error('원장 그룹은 앱에서 직접 삭제하세요.');
  const lock=await tx.get('system/groupNameRevision'),revision=lock?data(lock.fields).revision:0;
  if(!Number.isSafeInteger(revision)||revision<0||revision>=2147483647)throw Error('그룹 변경 버전 확인');
  await tx.commit([{delete:name(path),currentDocument:{updateTime:target.updateTime}},set('system/groupNameRevision',{revision:revision+1})]);
  return {deleted:true,groupId:g,members:0,trips:0,cascade:false};
 });
}

 return {publishFreshShare,revokeFreshShare,listFreshShares,listFreshParticipants,listFreshDeletionJobs,deleteFreshTrip,deleteFreshGroup,initializeGroupGuard};
}
const local=createAuthority();
export const {publishFreshShare,revokeFreshShare,listFreshShares,listFreshParticipants,listFreshDeletionJobs,deleteFreshTrip}=local;
export function createTrustedDeletionAuthority(t){
 checkedTransport(t);const a=createAuthority(t);
 return Object.freeze({deleteTrip:(request,options)=>a.deleteFreshTrip(request,{...options,strict:true}),listDeletionJobs:masterUid=>a.listFreshDeletionJobs({masterUid,strict:true}),deleteGroup:request=>a.deleteFreshGroup(request),initializeGroupGuard:request=>a.initializeGroupGuard(request)});
}
