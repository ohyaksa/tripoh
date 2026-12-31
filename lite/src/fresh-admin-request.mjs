// Only a non-executable operation request, not a credential or proof.
// The trusted owner-operated tool independently authenticates and rechecks it.
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const id=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,80}$/.test(x);
export function serializeFreshAdminRequest(v){
 if(!keys(v,['command','request']))throw Error('관리자 요청 형식 확인');
 const r=v.request;
 if(v.command==='delete-group'){
  if(!keys(r,['groupId','groupName','generation','confirmation','secondConfirmation'])||! /^[a-f0-9]{48}$/.test(r.groupId??'')||typeof r.groupName!=='string'||!r.groupName.trim()||r.groupName.length>80||! /^(g4-[a-f0-9]{32}|g3-010-fresh)$/.test(r.generation??'')||r.confirmation!=='DELETE_GROUP'||r.secondConfirmation!=='PERMANENT_DELETE')throw Error('그룹 삭제 요청 확인');
  return JSON.stringify({command:v.command,request:r},null,2)+'\n';
 }
 if(!r||!id(r.tripId)||!/^[0-9a-f-]{36}$/.test(r.epoch??''))throw Error('여행 및 세대 확인');
 if(v.command==='provision-roster'){
  if(!keys(r,['tripId','epoch','participants','treasurerId','confirmation'])||r.confirmation!=='PROVISION_VERIFIED_ROSTER'||!Array.isArray(r.participants)||r.participants.length<1||r.participants.length>40||new Set(r.participants).size!==r.participants.length||!r.participants.every(id)||!(r.treasurerId===''||id(r.treasurerId)))throw Error('참가자 요청 확인');
 }else if(v.command==='close-settlement'){
  if(!keys(r,['tripId','epoch','opId','expectedRevision','confirmation','offlineConfirmed'])||!id(r.opId)||!Number.isSafeInteger(r.expectedRevision)||r.expectedRevision<0||r.confirmation!=='CONFIRM_GROUP_SETTLEMENT'||r.offlineConfirmed!==true)throw Error('정산 요청 확인');
 }else if(v.command==='delete-trip'){
  if(!keys(r,['tripId','epoch','tripName','confirmation','secondConfirmation'])||typeof r.tripName!=='string'||!r.tripName.length||r.tripName.length>100||r.confirmation!=='DELETE_TRIP'||r.secondConfirmation!=='PERMANENT_DELETE')throw Error('삭제 요청 확인');
 }else throw Error('허용되지 않은 요청');
 return JSON.stringify({command:v.command,request:r},null,2)+'\n';
}
export function downloadFreshAdminRequest(v){
 const url=URL.createObjectURL(new Blob([serializeFreshAdminRequest(v)],{type:'application/json'})),a=document.createElement('a');
 a.download='TripOh-'+v.command+'-request.json';a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
