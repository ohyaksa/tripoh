// G2-005 opt-in isolated screen. Caller must supply connectIsolatedPlan(...).planVNext.
// Never mounted by normal production connect or legacy route/save handlers.
import {mountSegmentServices} from './segment-service-editor.mjs';
import {slotMarked,markSlot} from './plan-vnext-stay.mjs';
import {mountWaypointEditor} from './segment-waypoint-editor.mjs';
const add=(parent,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;parent.append(e);return e;};
const button=(p,t,f)=>{const b=add(p,'button',t);b.type='button';b.onclick=f;return b;};
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const modes={route:['여행구간','saveFromRoute'],schedule:['세부 일정','saveFromSchedule'],service:['세부 메뉴','saveFromService']};
export async function mountIsolatedDomainEditor(root,{api,tripId,role='master',makeOp=()=>crypto.randomUUID(),initialMode='route',domainFilter=null,unified=false,onSaved=()=>{}}){
 if(role!=='master'){const snap=await api.readDomains(tripId);root.replaceChildren();for(const r of snap.rows)add(root,'p',r.date+' '+r.time+' '+r.place);return;}
 let snap,records,waypoints,mode=Object.hasOwn(modes,initialMode)?initialMode:'route',pending=false,retry=null;
 const current=()=>[...records,...waypoints.map(({kind,...w})=>({...w,kind:'waypoint',waypointKind:kind}))];
 const changed=()=>{const old=new Map(snap.privateRecords.map(r=>[r.id,canonical(r)]));return current().filter(r=>old.get(r.id)!==canonical(r));};
 const load=async()=>{snap=await api.readDomains(tripId,{includePrivate:true});records=structuredClone(snap.privateRecords.filter(r=>r.kind!=='waypoint'));waypoints=structuredClone(snap.privateRecords.filter(r=>r.kind==='waypoint').map(({waypointKind,kind,...r})=>({...r,kind:waypointKind})));retry=null;};
 const draw=()=>{
  root.replaceChildren();add(root,'h2',unified?'숙박·교통·예약·경유지 입력':'신규 DB 격리 입력 · '+modes[mode][0]);
  const nav=unified?null:add(root,'nav');if(nav)for(const [k,[title]] of Object.entries(modes))button(nav,title,()=>{if(pending||changed().length){status.textContent='저장 또는 입력 취소 후 이동하세요.';return;}mode=k;draw();}).disabled=k===mode;
  const status=add(root,'p');status.setAttribute('role','status');
  const content=add(root,'div');
  if(mode==='schedule')for(const row of snap.schedules){
   const line=add(content,'p',(row.date??'')+' '+(row.time??'')+' '+(row.place??row.id)+(row.timeFixed?' · 시간고정':'')+(row.done?' · 완료':''));
   const r=records.find(x=>'d_'+x.id===row.groupId&&x.stayPlan);
   if(r&&row.stateKey)for(const [key,label] of [['locked','시간고정'],['completed','완료']]){
    const b=button(line,label,()=>{if(pending)return;if(!slotMarked(r.stayPlan[key],row.stateKey))r.stayPlan[key]=markSlot(r.stayPlan[key],row.stateKey);b.disabled=true;status.textContent='상태 변경 대기 · 저장하세요.';});b.disabled=slotMarked(r.stayPlan[key],row.stateKey);
   }
  }
  const originals=new Set(snap.privateRecords.map(r=>r.id));
  for(const visit of snap.plan.visits.filter(v=>!v.archived)){
   const section=add(content,'section');add(section,'h3',(visit.order+1)+'구간');
   if(domainFilter!=='waypoint')mountSegmentServices(section,{visit,plan:snap.plan,records,originalIds:originals,isolated:true,domainFilter});
   if(!domainFilter||domainFilter==='waypoint')mountWaypointEditor(section,{visit,rows:waypoints,originalIds:originals,schedules:snap.schedules.filter(s=>s.locator?.kind==='single'),scope:{value:snap.trip.scope},isolated:true});
  }
  const save=button(root,'신규 DB 저장',async()=>{
   if(pending)return;const delta=changed();if(!delta.length){status.textContent='변경 없음';return;}
   if(delta.length>8){status.textContent='한 번에 최대 8개 자료를 변경하세요.';return;}
   pending=true;save.disabled=cancel.disabled=true;content.inert=true;
   const signature=canonical(delta);if(!retry||retry.signature!==signature)retry={signature,opId:makeOp()};
   let committed=false;
   try{await api[modes[mode][1]](tripId,{records:delta,expectedRevision:snap.revision,opId:retry.opId});committed=true;await load();draw();onSaved(snap.revision);}
   catch(e){status.textContent=(committed?'저장 완료 · 다시 조회 필요: ':'저장 실패 · 입력 보존: ')+e.message;}
   finally{pending=false;save.disabled=cancel.disabled=false;content.inert=false;}
  });
  const cancel=button(root,'입력 취소 / 다시 조회',async()=>{if(pending)return;if(changed().length&&!confirm('저장하지 않은 입력을 취소할까요?'))return;pending=true;save.disabled=cancel.disabled=true;content.inert=true;try{await load();draw();}catch(e){status.textContent=e.message;}finally{pending=false;save.disabled=cancel.disabled=false;content.inert=false;}});
 };
 await load();draw();return Object.freeze({canLeave:()=>!pending&&!changed().length});
}
