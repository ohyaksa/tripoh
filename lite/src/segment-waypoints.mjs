// Independent route waypoints; public itinerary fields and private notes are distinct documents.
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const fail=()=>{throw Error('경유지 자료 또는 연결 확인');};
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export const MAX_WAYPOINTS=200;
export const waypointFields=['id','segmentId','name','kind','address','lat','lng','date','time','durationMinutes','scheduleId','archived'];
export function normalizeWaypoints(rows,plan,trip,schedules, {privateNotes=true}={}){
 if(!Array.isArray(rows)||rows.length>MAX_WAYPOINTS)fail();
 const ids=new Set(),visits=new Map(plan.visits.map(v=>[v.id,v])),scheduleMap=new Map(schedules.map(s=>[s.id,s]));
 return rows.map(row=>{
  const keys=privateNotes?[...waypointFields,'memo']:waypointFields;
  if(!exact(row,keys)||!id(row.id)||ids.has(row.id)||!id(row.segmentId)||!visits.has(row.segmentId)||typeof row.archived!=='boolean'||
   typeof row.name!=='string'||!row.name.trim()||row.name!==row.name.trim()||row.name.length>160||
   !['pass','visit'].includes(row.kind)||typeof row.address!=='string'||row.address.length>300||
   (row.lat===null)!==(row.lng===null)||row.lat!==null&&(!Number.isFinite(row.lat)||!Number.isFinite(row.lng)||Math.abs(row.lat)>90||Math.abs(row.lng)>180)||
   row.date!==null&&(!date(row.date)||row.date<trip.start||row.date>trip.end)||
   row.time!==null&&(typeof row.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)||row.date===null)||
   row.durationMinutes!==null&&(!Number.isInteger(row.durationMinutes)||row.durationMinutes<0||row.durationMinutes>1440)||
   row.scheduleId!==null&&(!id(row.scheduleId)||!scheduleMap.has(row.scheduleId))||
   privateNotes&&(typeof row.memo!=='string'||row.memo.length>2000))fail();
  const v=visits.get(row.segmentId);
  if(!row.archived&&(v.archived||row.date!==null&&(v.start&&row.date<v.start||v.end&&row.date>v.end)))fail();
  ids.add(row.id);return Object.fromEntries(keys.map(k=>[k,row[k]]));
 });
}
export function waypointDocuments(row){const {id,memo,...publicData}=row;return {publicData,note:{memo}};}
export function readWaypoints(index,rows,notes,plan,trip,schedules){
 const privateNotes=notes!==null;
 if(!Array.isArray(index)||!Array.isArray(rows)||rows.some(r=>!exact(r,waypointFields))||new Set(index).size!==index.length||index.length!==rows.length||privateNotes&&notes.length!==rows.length)fail();
 const m=new Map(rows.map(r=>[r.id,r])),n=new Map((notes??[]).map(r=>[r.id,r]));
 if(m.size!==index.length||index.some(k=>!m.has(k))||privateNotes&&(n.size!==index.length||index.some(k=>!exact(n.get(k),['id','memo']))))fail();
 return normalizeWaypoints(index.map(k=>privateNotes?{...m.get(k),memo:n.get(k).memo}:m.get(k)),plan,trip,schedules,{privateNotes});
}
export function waypointDelta(previous,next){
 const old=new Map(previous.map(r=>[r.id,r]));
 const changes=[];
 for(const row of next){const prior=old.get(row.id);if(prior&&prior.segmentId!==row.segmentId)throw Error('경유지 구간 변경 불가 · 보관 후 새 등록');old.delete(row.id);
  const d=waypointDocuments(row),p=prior?waypointDocuments(prior):null;
  if(!p||JSON.stringify(p.publicData)!==JSON.stringify(d.publicData)||p.note.memo!==d.note.memo)changes.push({id:row.id,...d});
 }
 if(old.size)throw Error('경유지는 삭제 대신 보관하세요.');
 return changes;
}
export function newWaypoint(id,segmentId){return {id,segmentId,name:'',kind:'pass',address:'',lat:null,lng:null,date:null,time:null,durationMinutes:null,scheduleId:null,archived:false,memo:''};}
