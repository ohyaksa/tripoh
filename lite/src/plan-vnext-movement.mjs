// New DB calculation only. No dwell/buffer time is read, inferred, emitted, or stored.
// Existing historic itinerary planner is left unchanged for legacy backups and operation history.
const minute=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):null;
const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export function previewMovementShift(rows,{day,selected,offset}){
 if(!Array.isArray(rows)||!Number.isInteger(day)||day<1||!Number.isInteger(offset)||offset===0||Math.abs(offset)>1439||!Array.isArray(selected)||selected.length<1||selected.length>8||new Set(selected).size!==selected.length)throw Error('변경 일차·시간·대상 1~8개 확인');
 const timed=rows.filter(r=>r.day===day&&minute(r.time)!==null).sort((a,b)=>minute(a.time)-minute(b.time)||a.id.localeCompare(b.id));
 const chosen=new Set(selected),errors=[],warnings=[],patches=[],next=[];
 if(new Set(timed.map(x=>x.id)).size!==timed.length||selected.some(id=>!timed.some(r=>r.id===id)))throw Error('해당 일차의 시간 지정 일정만 선택');
 for(const r of timed){let n=minute(r.time);if(chosen.has(r.id)){
  if(r.locator?.kind!=='single'||r.readOnly||r.timeFixed||r.done)errors.push({id:r.id,reason:'연동·고정·완료 일정은 직접 시간 조정 불가'});
  else{n+=offset;if(n<0||n>=1440)errors.push({id:r.id,reason:'여행 일차 경계 초과'});else patches.push({id:r.id,fields:{time:clock(n)}});}
 }next.push({...r,minute:n});}
 for(let i=1;i<next.length;i++){const a=next[i-1],b=next[i];if(!chosen.has(a.id)&&!chosen.has(b.id))continue;
  if(b.minute<=a.minute)errors.push({id:b.id,reason:'시작 시간 역순 또는 중복'});
  if(Number.isFinite(a.manualMins)&&a.manualMins>=0){if(b.minute-a.minute<a.manualMins)errors.push({id:b.id,reason:'등록된 이동시간보다 간격이 짧음'});}
  else warnings.push({id:b.id,reason:'이동시간 미입력 · 간격 직접 확인'});
 }
 return {ok:errors.length===0,patches:errors.length?[]:patches,errors,warnings};
}
