// V46.3 explicit outbox management in the authenticated trip screen.
import {listDrafts} from './offline-queue.mjs';
import {createOfflineSync} from './offline-sync.mjs';
const add=(p,t,v)=>{const e=document.createElement(t);if(v!==undefined)e.textContent=v;p.append(e);return e;};
const labels={queued:'미전송',sending:'전송 결과 확인 필요',uncertain:'저장 미확인',conflict:'충돌',rejected:'권한 또는 입력 확인 필요',confirmed:'서버 저장 확인',discarded:'취소'};
export function mountOfflineSyncPanel(root,{api,scope,active=()=>true}){
 const d=add(root,'details');add(d,'summary','오프라인 미전송 지출');const info=add(d,'p','기기에 저장한 지출을 현재 로그인 권한으로 확인하거나 전송합니다.');const out=add(d,'div');const status=add(d,'small');status.setAttribute('role','status');
 const sync=createOfflineSync({api,projectId:scope.projectId});let busy=false;
 async function draw(){
  const u=await api.session();if(u.uid!==scope.localId||!active()||!d.isConnected)return;
  const rows=await listDrafts(scope);if(!active()||!d.isConnected)return;
  out.replaceChildren();const drafts=rows.filter(r=>r.kind==='expense-create'&&r.state!=='discarded');
  if(!drafts.length)add(out,'p','기기에 저장한 지출 없음');
  for(const r of drafts){
   const a=add(out,'article');add(a,'p',r.payload.place+' · '+r.payload.amount.toLocaleString('ko-KR')+'원 · '+(labels[r.state]??r.state));
   if(!['queued','sending','uncertain'].includes(r.state))continue;
   const b=add(a,'button',r.state==='queued'?'서버 전송':'서버 저장 확인');b.type='button';
   b.onclick=async()=>{
    if(busy||!active()||!d.isConnected)return;
    if(r.state==='queued'&&!confirm('이 지출을 Firebase에 저장할까요?'))return;
    busy=true;b.disabled=true;status.textContent='서버 확인 중…';
    try{const v=await (r.state==='queued'?sync.sendExpense(scope,r.opId):sync.reconcileExpense(scope,r.opId));if(active()){status.textContent=labels[v.state]??v.state;await draw();}}
    catch(e){if(active())status.textContent=e.message;}
    finally{busy=false;b.disabled=false;}
   };
  }
 }
 d.addEventListener('toggle',()=>{if(d.open&&!busy)void draw().catch(e=>{if(active())status.textContent=e.message;});});
 return d;
}
