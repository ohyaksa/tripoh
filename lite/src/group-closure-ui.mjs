import {countPendingTripExpenses} from './offline-queue.mjs';
const add=(p,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.append(e);return e;};
const won=v=>Number(v).toLocaleString('ko-KR')+'원';
export function closureTimeLabel(v){const d=v?.toDate?v.toDate():new Date(Number(v?.seconds)*1000+Number(v?.nanoseconds??0)/1e6);return Number.isFinite(d.getTime())?d.toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST':'시각 확인 필요';}
export function mountClosureControls(root,{api,trip,config,closure,readiness,actor,master,readOnly,active,work,dirty,reload,onReopened,offlineScope=null}){
 if(!api.loadClosure||!api.listClosureHistory)return;
 const d=add(root,'details');add(d,'summary','정산 확정 및 이전 이력');const body=add(d,'div'),msg=add(d,'p');msg.setAttribute('role','status');let loaded=false;
 const manager=master||actor===config.treasurerId;
 async function checkLocal(){if(!offlineScope)return;const pending=await countPendingTripExpenses({...offlineScope,tripId:trip.id});if(!active())throw Error('여행 화면이 변경되었습니다.');if(pending)throw Error('이 기기에 미확인 지출 '+pending+'건이 남아 있습니다. 미전송 지출 화면에서 먼저 확인하세요. 정산 확인 중이라면 확인을 취소한 뒤 전송할 수 있습니다.');}
 if(manager&&!readOnly&&closure?.state!=='closed')add(root,'small','다른 참가자·기기에 남아 있는 미전송 기록은 서버에서 자동 확인할 수 없습니다. 모든 참가자의 기록 전송 여부를 확인한 뒤 정산하세요.');
 const run=(fn)=>work('closure',root,msg,async()=>{if(dirty())throw Error('입력 중인 자료를 먼저 저장하거나 취소하세요.');await fn();});
 const button=(p,label,fn)=>{const b=add(p,'button',label);b.type='button';b.onclick=fn;return b;};
 const name=id=>config.labels?.[id]??(id==='master'?'마스터':'정산 담당자');
 function show(p,v){add(p,'strong','확정 공동비용 '+won(v.snapshot.common));add(p,'small','공금 개인사용 '+won(v.snapshot.fundPersonal)+' · '+v.snapshot.participantCount+'명');add(p,'small','확정 '+closureTimeLabel(v.closedAt)+' · '+name(v.recordedBy));}
 if(closure?.state==='closed'){show(root,closure);
  if(master&&!trip.archived&&api.reopenFinalization){const label=add(root,'label','재개방 사유'),reason=add(label,'textarea');reason.maxLength=160;reason.setAttribute('aria-label','정산 재개방 사유');button(root,'정산 재개방',async()=>{let reopened=false;await run(async()=>{if(!reason.value.trim())throw Error('정정 사유를 입력하세요.');if(!confirm('기존 확정 결과를 보존하고 정산을 재개방할까요?'))return;await api.reopenFinalization(trip.id,closure.token,reason.value,'REOPEN_GROUP_SETTLEMENT');reopened=true;});if(reopened&&active()){if(onReopened)await onReopened();else await reload();}});}
 }else if(closure?.state==='checking'){
  if(!readOnly&&actor===closure.recordedBy&&api.confirmFinalization){button(root,'최종 정산 확정',()=>run(async()=>{await checkLocal();if(!confirm('모든 참가자의 미전송 지출 여부와 실제 입출금 기록을 직접 확인했습니까? 최종 정산을 확정할까요?'))return;await checkLocal();await api.confirmFinalization(trip.id,closure.token,'CONFIRM_GROUP_SETTLEMENT');if(active())await reload();}));}
  if((master||actor===closure.recordedBy)&&api.cancelFinalization)button(root,'정산 확인 취소',()=>run(async()=>{if(!confirm('정산 확인을 취소하고 장부 수정을 허용할까요?'))return;await api.cancelFinalization(trip.id,closure.token);if(active())await reload();}));
 }else if(manager&&!readOnly&&readiness.readyToClose&&api.beginFinalization){button(root,'정산 확인 시작',()=>run(async()=>{await checkLocal();if(!confirm('모든 참가자의 미전송 지출 여부를 확인했습니까? 공동 장부 변경을 일시 중지하고 최종 확인을 시작할까요?'))return;await checkLocal();await api.beginFinalization(trip.id);if(active())await reload();}));}
 async function history(){if(loaded||!active())return;loaded=true;body.textContent='이전 확정 기록 확인 중';try{const rows=await api.listClosureHistory(trip.id);if(!active())return;body.replaceChildren();if(!rows.length)add(body,'small','이전 재개방 기록이 없습니다.');for(const h of rows.slice().sort((a,b)=>Number(b.reopenedAt?.seconds??0)-Number(a.reopenedAt?.seconds??0))){const a=add(body,'article');show(a,h.closure);add(a,'p','재개방 사유: '+h.reason);add(a,'small','재개방 '+closureTimeLabel(h.reopenedAt));}}catch(e){if(active()){loaded=false;body.textContent=e.message;button(body,'다시 확인',history);}}}d.ontoggle=()=>{if(d.open)void history();};
}
