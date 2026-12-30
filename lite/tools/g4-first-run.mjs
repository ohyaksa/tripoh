// Trusted owner host only. The reset inventory is READ ONLY; it never deletes.
// After a separately approved, exclusive maintenance/reset, replace just the
// authenticated master's UID mapping + generation atomically. No account/IAM changes.
import {createHash} from 'node:crypto';
import {checkedTransport} from '../src/plan-trusted-transport.mjs';
import {markerMatches} from '../src/g4-target.mjs';
const fail=s=>{throw Error('최초 정식 운영 중단: '+s);};
const segment=s=>typeof s==='string'&&/^[-_a-zA-Z0-9@.+]{1,254}$/.test(s)&&s!=='.'&&s!=='..';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const travelRoots=new Set(['trips','planVNextTrips','sharedTrips','shareRegistry','guestInvites','tripDeletionJobs','restoreJobs','planAuthorities']);
const authorityRoots=new Set(['members','groups']);
const roots=new Set(['system',...travelRoots,...authorityRoots]);
const safePath=p=>typeof p==='string'&&p.split('/').length%2===0&&p.split('/').length<=20&&p.split('/').every(segment);
export function classifyFirstRunPath(p){
 if(!safePath(p))return 'unknown-stop';
 if(p==='system/master')return 'master-anchor-reseed';
 const root=p.split('/')[0];
 if(travelRoots.has(root))return 'travel-test-reset';
 if(authorityRoots.has(root))return 'authority-test-reset';
 return 'unknown-stop';
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ts=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(v);
const pageSize=100, maxRows=3000, maxPages=300;
const encoded=p=>p.split('/').map(x=>encodeURIComponent(x)).join('/');
async function pages(read,key){
 let token='',seen=new Set(),list=[],n=0;
 do {
  if(++n>maxPages)fail('페이지 한도');
  const r=await read(token);
  if(!r||typeof r!=='object'||(r[key]!==undefined&&!Array.isArray(r[key])))fail('목록 응답');
  list.push(...(r[key]??[]));
  token=r.nextPageToken??'';
  if(list.length>maxRows||typeof token!=='string'||token.length>8192||(token&&seen.has(token)))fail('목록 한도 또는 반복');
  seen.add(token);
 }while(token);
 return list;
}
export function createFirstRunBootstrap({transport,verifyExistingMaster}){
 checkedTransport(transport);
 if(typeof verifyExistingMaster!=='function'||transport.marker.databaseId!=='(default)')fail('신뢰 관리자 대상');
 const prefix=transport.database+'/documents/';
 const masterName=prefix+'system/master', markerName=prefix+'system/freshGeneration';
 async function who(){
  const v=await verifyExistingMaster();
  if(v?.role!=='master'||!segment(v.uid)||!markerMatches(v.target,transport.marker))fail('기존 Google 소유자 검증');
  return v.uid;
 }
 async function scan(){
  const rows=[],visited=new Set();
  const children=async p=>{
   const cs=await pages(t=>transport.call('/documents'+(p?'/'+encoded(p):'')+':listCollectionIds',{pageSize,...(t?{pageToken:t}:{})}),'collectionIds');
   if(cs.some(c=>!segment(c))||new Set(cs).size!==cs.length)fail('컬렉션 경로 또는 중복');
   return cs.sort();
  };
  async function walkCollection(c){
   const docs=await pages(t=>{
    const q=new URLSearchParams({pageSize:String(pageSize),showMissing:'true','mask.fieldPaths':'__name__'});
    if(t)q.set('pageToken',t);
    return transport.call('/documents/'+encoded(c)+'?'+q);
   },'documents');
   if(!docs.length)fail('컬렉션과 문서 목록 불일치');
   for(const d of docs){
    const parent=prefix+c+'/';
    if(typeof d?.name!=='string'||!d.name.startsWith(parent))fail('다른 DB 또는 컬렉션');
    const id=d.name.slice(parent.length),path=c+'/'+id;
    if(!segment(id)||!safePath(path)||visited.has(path)||visited.size>=maxRows)fail('문서 경로·깊이·한도');
    const kind=classifyFirstRunPath(path);
    if(kind==='unknown-stop')fail('미분류 문서');
    const exists=d.updateTime!==undefined;
    if(exists?(!ts(d.updateTime)||!ts(d.createTime)):(d.createTime!==undefined||d.fields!==undefined))fail('문서 메타자료 불일치');
    visited.add(path);rows.push({path,kind,exists,updateTime:exists?d.updateTime:null});
    const cs=await children(path);
    if(kind==='master-anchor-reseed'&&cs.length)fail('관리자 문서의 미분류 하위 자료');
    if(!exists&&!cs.length)fail('부모 없는 문서의 하위 조회 불일치');
    for(const cc of cs)await walkCollection(path+'/'+cc);
   }
  }
  const top=await children('');
  if(top.some(c=>!roots.has(c)))fail('미분류 루트 컬렉션');
  for(const c of top)await walkCollection(c);
  return {roots:top,rows:rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)};
 }
 function review(result,uid){
  const anchor=result.rows.find(x=>x.path==='system/master');
  if(!anchor?.exists)fail('기존 관리자 UID 매핑 보존 필요');
  const counts={travel:0,authority:0,master:0,missingParents:0};
  for(const row of result.rows){
   if(!row.exists)counts.missingParents++;
   else if(row.kind==='travel-test-reset')counts.travel++;
   else if(row.kind==='authority-test-reset')counts.authority++;
   else if(row.kind==='master-anchor-reseed')counts.master++;
  }
  return {roots:result.roots,rows:result.rows,counts,resetCandidates:counts.travel+counts.authority,masterReplaced:1,inventoryDigest:digest({target:transport.marker,uid,...result}),readOnly:true};
 }
 async function preflight(){
  const uid=await who(),a=await scan(),b=await scan();
  if(!same(a,b)||await who()!==uid)fail('인벤토리 또는 관리자 변경');
  const result=review(a,uid);
  return {uid,result};
 }
 async function empty(){
  const a=await preflight();
  if(a.result.rows.length!==1||a.result.counts.master!==1||a.result.resetCandidates!==0||a.result.counts.missingParents!==0||!same(a.result.roots,['system']))fail('기존 시험 자료 또는 숨은 경로 잔존');
  return a;
 }
 return Object.freeze({
  // Returns paths + updateTime, never document fields or credentials.
  // Read-only inspection is not a deletion authorization or maintenance lock.
  async inspectReset(){return (await preflight()).result;},
  async inspect(){return (await empty()).result;},
  async seed(req){
   if(!exact(req,['confirmation','maintenanceConfirmed','expectedDigest'])||req.confirmation!=='SEED_FIRST_GENERATION_VERIFIED_MASTER_ONLY'||req.maintenanceConfirmed!==true||! /^[0-9a-f]{64}$/.test(req.expectedDigest))fail('별도 초기 설정 및 독점 유지보수 확인');
   const {uid,result}=await empty();
   if(result.inventoryDigest!==req.expectedDigest)fail('검토된 초기화 후 인벤토리 불일치');
   const anchor=result.rows[0];
   const {transaction}=await transport.call('/documents:beginTransaction',{options:{readWrite:{}}});
   if(typeof transaction!=='string'||!transaction)fail('트랜잭션');
   let done=false;
   try {
    const found=await transport.call('/documents:batchGet',{transaction,documents:[masterName,markerName]});
    if(!Array.isArray(found)||found.length!==2||!found.some(x=>x.missing===markerName)||!found.some(x=>x.found?.name===masterName&&x.found.updateTime===anchor.updateTime&&x.found.fields?.uid?.stringValue===uid))fail('기존 관리자/세대 변경');
    const b=await scan();
    if(!same({roots:result.roots,rows:result.rows},b)||await who()!==uid)fail('초기 설정 직전 변경');
    const markerFields=Object.fromEntries(Object.entries(transport.marker).map(([k,v])=>[k,{stringValue:v}]));
    // Full replacement removes ALL legacy master document fields except the
    // demonstrably same Google UID. No delete, no new owner, no client fallback.
    await transport.call('/documents:commit',{transaction,writes:[
     {update:{name:masterName,fields:{uid:{stringValue:uid}}},currentDocument:{updateTime:anchor.updateTime}},
     {update:{name:markerName,fields:markerFields},currentDocument:{exists:false}}
    ]});done=true;
    const m=await transport.call('/documents/system/master'),g=await transport.call('/documents/system/freshGeneration');
    if(!exact(m?.fields,['uid'])||m.fields.uid.stringValue!==uid||!same(Object.fromEntries(Object.entries(g?.fields??{}).sort().map(([k,v])=>[k,v.stringValue])),Object.fromEntries(Object.entries(transport.marker).sort()))||await who()!==uid)fail('설정 반영 확인 필요; 재실행 금지');
    return {initialized:true,masterReseeded:true,members:0,groups:0,travel:0,existingGoogleIdentityPreserved:true};
   }finally{if(!done)try{await transport.call('/documents:rollback',{transaction});}catch{}}
  }
 });
}
