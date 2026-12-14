// Pure prototype only. No Firestore imports, no operational write or revision activation.
import {planItinerary,toMinute} from './itinerary-planner.mjs';
const fail=m=>{throw Error(m);};
export const MAX_ITINERARY_PATCHES=8;
const safeRev=n=>Number.isSafeInteger(n)&&n>=0&&n<Number.MAX_SAFE_INTEGER;
function canonical(v){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number'&&Number.isFinite(v))return v;if(Array.isArray(v))return v.map(canonical);if(v&&Object.getPrototypeOf(v)===Object.prototype)return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));fail('지원하지 않는 일정 자료 형식');}
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function snapshot({revision,day,rows}){
 if(!safeRev(revision)||!Number.isInteger(day)||day<1||day>366||!Array.isArray(rows)||!rows.length||rows.length>100||rows.some(r=>!r||typeof r.id!=='string'||!r.id||r.day!==day)||new Set(rows.map(r=>r.id)).size!==rows.length)fail('일차·변경번호·일정 범위 확인');
 return {revision,day,rows:canonical(rows).sort((a,b)=>a.id.localeCompare(b.id))};
}
function assertFresh(expected,current){const now=snapshot(current);if(!same(expected,now))fail('일정이 변경되었습니다. 다시 조회하고 조정하세요.');return now;}
const locked=r=>r.done===true||r.timeFixed===true;
const ordered=rows=>rows.filter(r=>r.archived!==true&&toMinute(r.time)!==null).slice().sort((a,b)=>toMinute(a.time)-toMinute(b.time)||a.id.localeCompare(b.id));
function calculate(before,options){
 if(!options||typeof options!=='object')fail('조정 방법 확인');
 const settings=options.settings??[];if(!Array.isArray(settings)||new Set(settings.map(s=>s.id)).size!==settings.length||settings.some(s=>!before.rows.some(r=>r.id===s.id)||Object.keys(s).some(k=>!['id','duration','buffer','fixed'].includes(k))))fail('미리보기 설정 확인');
 const overlay=new Map(settings.map(s=>[s.id,s]));
 const rows=before.rows.map(r=>{const o=overlay.get(r.id)??{};return {...r,duration:Object.hasOwn(o,'duration')?o.duration:r.durationMinutes??null,buffer:Object.hasOwn(o,'buffer')?(o.buffer??0):r.bufferMinutes??0,fixed:locked(r)||o.fixed===true};});
 const plan=planItinerary({rows,order:options.order,mode:options.mode,offset:options.offset,selected:options.selected,start:options.start,legs:options.legs});
 if(!plan.ok)fail('시간 충돌 또는 미확인 정보가 있습니다.');
 const prev=ordered(before.rows),oldNext=new Map(prev.map((r,i)=>[r.id,prev[i+1]?.id??null])),newNext=new Map(plan.rows.map((r,i)=>[r.id,plan.rows[i+1]?.id??null]));
 const planned=new Map(plan.rows.map(r=>[r.id,r]));
 const patches=[];
 const afterRows=before.rows.map(r=>{const target=planned.get(r.id);if(!target)return r;
  const patch={};if(target.time!==r.time){if(locked(r)||target.protected)fail('고정·완료 일정의 시간은 변경할 수 없습니다.');patch.time=target.time;}
  if(oldNext.get(r.id)!==newNext.get(r.id)&&(r.manualKm!=null||r.manualMins!=null)){
   if(locked(r))fail('보호된 일정의 기존 이동값은 별도로 확인해야 합니다.');
   if(r.manualKm!=null)patch.manualKm=null;if(r.manualMins!=null)patch.manualMins=null;
  }
  if(Object.keys(patch).length){patches.push({id:r.id,fields:patch});return {...r,...patch};}return r;
 });
 if(!patches.length)fail('변경할 시간이 없습니다.');
 if(patches.length>MAX_ITINERARY_PATCHES)fail('한 번에 변경할 수 있는 일정은 8개입니다. 범위를 줄이세요.');
 return {patches,after:snapshot({revision:before.revision+1,day:before.day,rows:afterRows})};
}
// This envelope does not persist temporary duration/fixed/buffer or travel estimates.
// The future transaction must independently enforce revision and full write authorization.
export function prepareItineraryChange(input,options){const before=snapshot(input),safe=canonical(options);const {patches,after}=calculate(before,safe);return {kind:'itinerary-change-preview',before,options:safe,patches,after};}
export function verifyItineraryChange(draft,current){if(draft?.kind!=='itinerary-change-preview')fail('변경안 확인');const before=assertFresh(draft.before,current),recalculated=prepareItineraryChange(before,draft.options);if(!same(draft,recalculated))fail('변경안 내용이 달라졌습니다.');return recalculated;}
export function prepareItineraryUndo(draft,current){
 if(draft?.kind!=='itinerary-change-preview')fail('원본 변경안 확인');const original=prepareItineraryChange(draft.before,draft.options);if(!same(draft,original))fail('원본 변경안 내용 확인');
 const now=assertFresh(original.after,current);if(!safeRev(now.revision+1))fail('변경번호 범위 확인');
 const byId=new Map(original.before.rows.map(r=>[r.id,r]));const patches=original.patches.map(p=>{const old=byId.get(p.id);return {id:p.id,fields:Object.fromEntries(Object.keys(p.fields).map(k=>[k,old[k]]))};});
 return {kind:'itinerary-undo-preview',before:now,patches,after:snapshot({revision:now.revision+1,day:now.day,rows:original.before.rows})};
}
