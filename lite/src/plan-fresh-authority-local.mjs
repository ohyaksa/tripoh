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
  await recheck();if(!paths.length)return txrun(async tx=>{const j=await guardJob(tx);await tx.commit([...roots.map(p=>({delete:name(p)})),set(job,{ownerUid:u,state:'done',deleted:(j.deleted??0)+2})]);return {deleted:(j.deleted??0)+2,locked:true,done:true};});
  const part=paths.slice(0,batchSize);
  await txrun(async tx=>{const j=await guardJob(tx);const actual=await tx.getMany(part);if(actual.some(p=>!part.includes(p)))throw Error('삭제 경로 확인');await tx.commit([...actual.map(p=>({delete:name(p)})),set(job,{...j,deleted:(j.deleted??0)+actual.length})]);});
 }
 return {done:false,locked:true,retry:true};
}

 return {publishFreshShare,revokeFreshShare,listFreshShares,listFreshParticipants,listFreshDeletionJobs,deleteFreshTrip};
}
const local=createAuthority();
export const {publishFreshShare,revokeFreshShare,listFreshShares,listFreshParticipants,listFreshDeletionJobs,deleteFreshTrip}=local;
export function createTrustedDeletionAuthority(t){
 checkedTransport(t);const a=createAuthority(t);
 return Object.freeze({deleteTrip:(request,options)=>a.deleteFreshTrip(request,{...options,strict:true}),listDeletionJobs:masterUid=>a.listFreshDeletionJobs({masterUid,strict:true})});
}
