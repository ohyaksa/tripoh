import {checkedTransport} from './plan-trusted-transport.mjs';
// Read-only, local emulator-only metadata discovery. No deletion or production credentials.
import {request} from 'node:http';
const host='127.0.0.1:8787',base='/v1/projects/demo-tripoh-g2-003/databases/(default)/documents',prefix='projects/demo-tripoh-g2-003/databases/(default)/documents/';
const id=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(x))throw Error('자료 경로 확인');return x;};
const pathText=p=>p.map(id).join('/');
const guard=()=>{if(process.env.FIRESTORE_EMULATOR_HOST!==host)throw Error('격리 메타자료 전용');};
function call(path,body,optional=false){guard();return new Promise((resolve,reject)=>{const req=request({host:'127.0.0.1',port:8787,path:base+path,method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},signal:AbortSignal.timeout(12000)},res=>{let chunks=[];res.on('data',x=>chunks.push(x));res.on('error',reject);res.on('end',()=>{try{if(optional&&res.statusCode===404)return resolve(null);const v=JSON.parse(Buffer.concat(chunks).toString()||'{}');if(res.statusCode<200||res.statusCode>=300)throw Error('격리 메타자료 조회 실패 '+res.statusCode);resolve(v);}catch(e){reject(e);}})});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));});}
async function pages(read,key){let token='',seen=new Set(),all=[];do{const x=await read(token);if(!x||x[key]!==undefined&&!Array.isArray(x[key]))throw Error('메타자료 페이지 확인');all.push(...(x[key]??[]));if(all.length>1000)throw Error('메타자료 한도');token=x.nextPageToken??'';if(typeof token!=='string'||token&&seen.has(token))throw Error('메타자료 페이지 반복');seen.add(token);}while(token);return all;}
export async function readLocalTripInventory(tripId,masterUid,{limit=500}={}){
 guard();return readInventory(tripId,masterUid,{limit,call,prefix});
}
export async function readTrustedTripInventory(t,tripId,masterUid,{limit=500}={}){
 checkedTransport(t);return readInventory(tripId,masterUid,{limit,call:(p,b,o)=>t.call('/documents'+p,b,o),prefix:t.database+'/documents/'});
}
async function readInventory(tripId,masterUid,{limit,call,prefix}){
 if(!Number.isSafeInteger(limit)||limit<500||limit>3000)throw Error("inventory bound");
 id(tripId);id(masterUid);
 const master=await call('/system/master');if(master?.fields?.uid?.stringValue!==masterUid)throw Error('현재 마스터만 가능');
 const root=['trips',tripId],canonical=['planVNextTrips',tripId],rows=new Map();let visited=0;
 function add(p,exists){const k=pathText(p);if(rows.has(k)||++visited>limit||p.length>14)throw Error('중복 또는 메타자료 한도');rows.set(k,{path:k,exists});}
 async function walk(p,exists){add(p,exists);const q=pathText(p),cols=await pages(token=>call('/'+q+':listCollectionIds',{pageSize:100,...(token?{pageToken:token}:{})}),'collectionIds');if(new Set(cols).size!==cols.length)throw Error('하위 컬렉션 중복');for(const coll of cols){id(coll);const docs=await pages(token=>{const params=new URLSearchParams({pageSize:'100',showMissing:'true','mask.fieldPaths':'__name__'});if(token)params.set('pageToken',token);return call('/'+q+'/'+coll+'?'+params);},'documents');for(const d of docs){const expect=prefix+q+'/'+coll+'/';if(typeof d.name!=='string'||!d.name.startsWith(expect))throw Error('다른 여행 경로 차단');const k=id(d.name.slice(expect.length));await walk([...p,coll,k],Boolean(d.createTime||d.updateTime));}}}
 async function getRoot(p){const r=await call('/'+pathText(p)+'?mask.fieldPaths=__name__',undefined,true);await walk(p,Boolean(r));}
 await getRoot(root);await getRoot(canonical);
 for(const c of ['shareRegistry','guestInvites']){
  const found=await call(':runQuery',{structuredQuery:{from:[{collectionId:c}],where:{fieldFilter:{field:{fieldPath:'tripId'},op:'EQUAL',value:{stringValue:tripId}}},select:{fields:[{fieldPath:'__name__'}]},limit:501}});
  if(!Array.isArray(found)||found.filter(x=>x.document).length>500)throw Error('외부 연결 메타자료 한도');for(const x of found.filter(x=>x.document)){const name=x.document.name,pre=prefix+c+'/';if(!name.startsWith(pre))throw Error('외부 경로 확인');const key=id(name.slice(pre.length));if(!/^[a-f0-9]{48}$/.test(key))throw Error('공유 ID 확인');await getRoot([c,key]);if(c==='shareRegistry')await getRoot(['sharedTrips',key]);}
 }
 await getRoot(['restoreJobs',tripId]);await getRoot(['tripDeletionJobs',tripId]);
 const linked=[...rows.values()].sort((a,b)=>b.path.split('/').length-a.path.split('/').length||a.path.localeCompare(b.path));
 return {tripId,linked,existing:linked.filter(r=>r.exists).length,missingParents:linked.filter(r=>!r.exists).length,readOnly:true,unboundHistoricalSharesExcluded:true,globalPhotoAssetsExcluded:true};
}
