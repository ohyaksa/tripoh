// V27 trip-scoped supplementary features. Every request uses current server session.
const safeId=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(x))throw Error('자료 ID 확인');return x;};
const text=(x,max,required=false)=>{const v=String(x??'').trim();if(v.length>max||(required&&!v))throw Error('입력값 확인');return v;};
export function carData(input){
 const capacity=Number(input.capacity),driver=text(input.driver,80),name=text(input.name,80,true);
 const riders=Array.isArray(input.riders)?input.riders.map(x=>text(x,80,true)):String(input.riders??'').split(',').map(x=>x.trim()).filter(Boolean).map(x=>text(x,80,true));
 if(!Number.isInteger(capacity)||capacity<1||capacity>20||riders.length>capacity-1||new Set(riders).size!==riders.length||(driver&&riders.includes(driver)))throw Error('차량 인승·중복 탑승자를 확인하세요.');
 return {name,capacity,driver,riders};
}
// Stable IDs are authoritative; names are display snapshots, including duplicate names.
export function memberCarData(input,roster){
 const capacity=Number(input.capacity),name=text(input.name,80,true),driverId=String(input.driverId??''),riderIds=input.riderIds??[];
 const byId=new Map(roster.filter(m=>m.active!==false).map(m=>[m.memberId,m.name]));
 const allowed=id=>id==='master'||(/^[a-f0-9]{48}$/.test(id)&&byId.has(id));
 if(!Array.isArray(riderIds)||!Number.isInteger(capacity)||capacity<1||capacity>20||riderIds.length>capacity-1||new Set(riderIds).size!==riderIds.length||(driverId&&!allowed(driverId))||riderIds.some(id=>!allowed(id)||id===driverId))throw Error('차량 인승·회원 배정을 확인하세요.');
 const label=id=>id==='master'?'마스터':text(byId.get(id),80,true);
 return {name,capacity,driver:driverId?label(driverId):'',riders:riderIds.map(label),driverId,riderIds:[...riderIds]};
}
export function checkData(input,assignee=input.assignee??''){return {title:text(input.title,120,true),category:text(input.category,80),assignee:assignee?safeId(assignee):'',done:input.done===true};}
export function createTripExtras({db,f,session,randomId}){
 const col=(...p)=>db.collection(f,...p),doc=(...p)=>db.doc(f,...p),list=async(...p)=>(await db.getDocsFromServer(col(...p))).docs.map(x=>({...x.data(),id:x.id}));
 const path=(t,...p)=>['trips',safeId(t),...p];
 const own=async()=>{const u=await session();return {...u,identity:u.role==='master'?'master':safeId(u.memberId)};};
 const master=async()=>{const u=await own();if(u.role!=='master')throw Error('마스터만 관리 가능');return u;};
 const parent=async t=>{const x=await db.getDocFromServer(doc(...path(t)));if(!x.exists())throw Error('여행 없음');return x.data();};
 return {
  async load(t){const u=await own();await parent(t);const [notices,checks,personal,cars]=await Promise.all([list(...path(t,'notices')),list(...path(t,'checklists')),list(...path(t,'personalChecks',u.identity,'items')),list(...path(t,'cars'))]);return {notices,checks,personal,cars};},
  async saveNotice(t,input,slot=null){await master();await parent(t);const d={title:text(input.title,30,true),body:text(input.body,300),date:text(input.date,10,true)};if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date))throw Error('날짜 확인');return db.runTransaction(f,async tx=>{
    if(slot){if(!['1','2','3','4','5'].includes(slot))throw Error('공지 슬롯 확인');const r=doc(...path(t,'notices',slot));if(!(await tx.get(r)).exists())throw Error('공지 없음');tx.set(r,d);return slot;}
    const refs=['1','2','3','4','5'].map(x=>doc(...path(t,'notices',x)));const rows=await Promise.all(refs.map(r=>tx.get(r)));const i=rows.findIndex(x=>!x.exists());if(i<0)throw Error('공지 최대 5개입니다.');tx.set(refs[i],d);return refs[i].id;
   });},
  async removeNotice(t,k){await master();await db.deleteDoc(doc(...path(t,'notices',safeId(k))));},
  async saveCheck(t,input,k=null,personal=false){const u=personal?await own():await master();await parent(t);const p=personal?path(t,'personalChecks',u.identity,'items'):path(t,'checklists');const d=checkData(input,personal?u.identity:input.assignee);const r=doc(...p,k?safeId(k):randomId());if(k)await db.updateDoc(r,d);else await db.setDoc(r,d);return r.id;},
  async markCheck(t,k,done,personal=false){const u=await own();await parent(t);const p=personal?path(t,'personalChecks',u.identity,'items'):path(t,'checklists');await db.updateDoc(doc(...p,safeId(k)),{done:done===true});},
  async removeCheck(t,k,personal=false){const u=personal?await own():await master();const p=personal?path(t,'personalChecks',u.identity,'items'):path(t,'checklists');await db.deleteDoc(doc(...p,safeId(k)));},
  async saveCar(t,input,k=null){await master();const trip=await parent(t);if(trip.archived)throw Error('여행을 먼저 복구하세요.');const roster=(await db.getDocsFromServer(db.query(col('members'),db.where('groupId','==',trip.groupId)))).docs.map(d=>d.data());const value=memberCarData(input,roster);const r=doc(...path(t,'cars',k?safeId(k):randomId()));if(k)await db.updateDoc(r,value);else await db.setDoc(r,value);return r.id;},
  async removeCar(t,k){await master();await db.deleteDoc(doc(...path(t,'cars',safeId(k))));}
 };
}
