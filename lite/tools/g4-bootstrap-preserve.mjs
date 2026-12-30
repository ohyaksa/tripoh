// No reset function. New generation setup after separately approved maintenance
// and travel deletion only. Read-only preflight until explicit seed operation.
// Existing authorization records are never rewritten.
import {checkedTransport} from '../src/plan-trusted-transport.mjs';
import {markerMatches} from '../src/g4-target.mjs';
const fail=s=>{throw Error('신규 DB 시작 중단: '+s);};
const safe=x=>typeof x==='string'&&/^[-_a-zA-Z0-9@.+]{1,254}$/.test(x)&&x!=='.'&&x!=='..';
const groupId=x=>typeof x==='string'&&/^[a-f0-9]{48}$/.test(x);
const exact=(v,k)=>v&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const unpack=v=>{if(Object.hasOwn(v,'stringValue'))return v.stringValue;if(Object.hasOwn(v,'booleanValue'))return v.booleanValue;if(Object.hasOwn(v,'nullValue'))return null;if(v.arrayValue)return (v.arrayValue.values??[]).map(unpack);fail('권한 자료 형식');};
const decode=f=>Object.fromEntries(Object.entries(f??{}).map(([k,v])=>[k,unpack(v)]));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const approvedRoots=new Set(['system','members','groups']);
async function pages(read,key,limit=1000){let next='',seen=new Set(),out=[];do{const x=await read(next);if(!x||x[key]!==undefined&&!Array.isArray(x[key]))fail('목록 응답');out.push(...(x[key]??[]));next=x.nextPageToken??'';if(out.length>limit||typeof next!=='string'||next&&seen.has(next))fail('목록 한도');seen.add(next);}while(next);return out;}
export function createPreservingBootstrap({transport,verifyExistingMaster}){
 checkedTransport(transport);if(typeof verifyExistingMaster!=='function')fail('관리자 증명');
 const name=p=>transport.database+'/documents/'+p;
 async function who(){const x=await verifyExistingMaster();if(x?.role!=='master'||!safe(x.uid)||!markerMatches(x.target,transport.marker))fail('기존 마스터 검증');return x.uid;}
 async function children(path){return pages(next=>transport.call('/documents'+(path?'/'+path:'')+':listCollectionIds',{pageSize:100,...(next?{pageToken:next}:{})}),'collectionIds');}
 async function scan(){
  const roots=await children('');if(new Set(roots).size!==roots.length||roots.some(k=>!approvedRoots.has(k)))fail('여행 또는 미분류 컬렉션 잔존');
  let docs=[];
  for(const c of roots){
   const list=await pages(next=>{const q=new URLSearchParams({pageSize:'100',showMissing:'true'});if(next)q.set('pageToken',next);return transport.call('/documents/'+c+'?'+q);},'documents');
   for(const d of list){const p=d.name?.slice(name('').length),id=p?.split('/')[1];if(!p||d.name!==name(c+'/'+id)||!safe(id)||!d.updateTime||!d.fields||await children(p).then(a=>a.length))fail('숨은 하위 문서 또는 비정상 권한 경로');docs.push({path:p,version:d.updateTime,value:decode(d.fields)});}
  }
  docs.sort((a,b)=>a.path.localeCompare(b.path));if(new Set(docs.map(x=>x.path)).size!==docs.length)fail('권한 경로 중복');
  return docs;
 }
 function validate(rows,uid){
  const m=rows.find(x=>x.path==='system/master');if(!m||!exact(m.value,['uid'])||m.value.uid!==uid||rows.some(x=>x.path.startsWith('system/')&&x.path!=='system/master'))fail('기존 마스터 또는 기존 세대 불일치');
  const groups=rows.filter(x=>x.path.startsWith('groups/')),members=rows.filter(x=>x.path.startsWith('members/')),gids=new Set(groups.map(x=>x.path.split('/')[1])),ids=new Set(),uids=new Set();
  for(const g of groups){const d=g.value;if(!groupId(g.path.split('/')[1])||Object.keys(d).some(x=>!['name','representativeMemberId','representativeMemberIds','masterParticipates'].includes(x))||typeof d.name!=='string'||!d.name.trim()||d.name.length>80||d.masterParticipates!==undefined&&typeof d.masterParticipates!=='boolean')fail('그룹 권한 자료');}
  for(const row of members){const d=row.value,email=row.path.split('/')[1],gs=d.groupIds??[d.groupId];if(!['email','name','groupId','memberId','active','uid'].every(k=>Object.hasOwn(d,k))||Object.keys(d).some(x=>!['email','name','groupId','groupIds','memberId','active','uid'].includes(x))||d.email!==email||email!==email.toLowerCase()||typeof d.name!=='string'||!d.name.trim()||d.name.length>80||!groupId(d.memberId)||ids.has(d.memberId)||!Array.isArray(gs)||gs.length<1||gs.length>8||new Set(gs).size!==gs.length||!gs.includes(d.groupId)||gs.some(g=>!gids.has(g))||typeof d.active!=='boolean'||(d.uid!==null&&(!safe(d.uid)||d.uid===uid||uids.has(d.uid))))fail('회원 UID 또는 권한 자료');
   ids.add(d.memberId);if(d.uid!==null)uids.add(d.uid);
  }
  for(const row of groups){const d=row.value,g=row.path.split('/')[1],rs=d.representativeMemberIds??(d.representativeMemberId?[d.representativeMemberId]:[]);if(!Array.isArray(rs)||new Set(rs).size!==rs.length||rs.some(x=>!groupId(x)||!members.some(m=>m.value.memberId===x&&m.value.active===true&&(m.value.groupIds??[m.value.groupId]).includes(g))))fail('대표 회원 권한 불일치');}
  return {master:1,members:members.length,groups:groups.length};
 }
 async function preflight(){const uid=await who(),a=await scan(),counts=validate(a,uid),b=await scan();if(!same(a,b)||await who()!==uid)fail('권한 검토 중 변경');return {uid,rows:a,counts};}
 return Object.freeze({
  async inspect(){const {counts}=await preflight();return {...counts,travelCollections:0,readOnly:true};},
  async seed({confirmation,maintenanceConfirmed,expectedCounts}){
   if(confirmation!=='SEED_GENERATION_PRESERVE_EXISTING_AUTHORITY'||maintenanceConfirmed!==true)fail('별도 초기 설정 및 독점 유지보수 확인');
   const a=await preflight();if(!exact(expectedCounts,['master','members','groups'])||!Object.keys(a.counts).every(k=>expectedCounts[k]===a.counts[k]))fail('권한 인벤토리 승인 불일치');
   const {transaction}=await transport.call('/documents:beginTransaction',{options:{readWrite:{}}});if(!transaction)fail('트랜잭션');
   let done=false;
   try{
    const expected=a.rows.map(x=>name(x.path));
    const found=await transport.call('/documents:batchGet',{transaction,documents:[...expected,name('system/freshGeneration')]});
    if(!Array.isArray(found)||found.length!==expected.length+1||found.filter(x=>x.found).length!==expected.length||!found.some(x=>x.missing===name('system/freshGeneration'))||a.rows.some(x=>!found.some(y=>y.found?.name===name(x.path)&&y.found.updateTime===x.version)))fail('권한 자료 변경');
    if(!same(a.rows,await scan())||await who()!==a.uid)fail('시작 전 재검토');
    const fields=Object.fromEntries(Object.entries(transport.marker).map(([k,v])=>[k,{stringValue:v}]));
    await transport.call('/documents:commit',{transaction,writes:[{update:{name:name('system/freshGeneration'),fields},currentDocument:{exists:false}}]});done=true;
    return {...a.counts,initialized:true,existingAuthorizationPreserved:true};
   }finally{if(!done)try{await transport.call('/documents:rollback',{transaction});}catch{}}
  }
 });
}
