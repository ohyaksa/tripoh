import {noteTitle} from './offline-note-ui.mjs';
// V46.3 explicit outbox management in the authenticated trip screen.
import {listDrafts,transitionDraft} from './offline-queue.mjs';
import {createOfflineSync} from './offline-sync.mjs';
const add=(p,t,v)=>{const e=document.createElement(t);if(v!==undefined)e.textContent=v;p.append(e);return e;};
const labels={queued:'미전송',sending:'전송 결과 확인 필요',uncertain:'저장 미확인',conflict:'충돌',rejected:'권한 또는 입력 확인 필요',confirmed:'서버 저장 확인',discarded:'취소'};
export function mountOfflineSyncPanel(root,{api,scope,active=()=>true}){
 const d=add(root,'details');add(d,'summary','오프라인 미전송 지출·메모');const info=add(d,'p','지출은 같은 계정으로 온라인 이용할 때 자동 저장됩니다. 메모와 사진은 확인 후 추가합니다. 저장 확인이 필요한 자료는 여기에서 확인하세요.');const out=add(d,'div');const status=add(d,'small');status.setAttribute('role','status');
 const sync=createOfflineSync({api,projectId:scope.projectId});let busy=false;
 async function draw(){
  const u=await api.session();if(u.uid!==scope.localId||!active()||!d.isConnected)return;
  const rows=await listDrafts(scope);if(!active()||!d.isConnected)return;
  out.replaceChildren();const drafts=rows.filter(r=>['expense-create','guide-note-edit'].includes(r.kind)&&r.state!=='discarded');
  if(!drafts.length)add(out,'p','기기에 보관한 기록 없음');
  for(const r of drafts){
   const a=add(out,'article'),isNote=r.kind==='guide-note-edit';
   add(a,'p',(isNote?noteTitle(r.recordId)+' · 메모 · 사진 '+r.payload.photos.length+'장':r.payload.place+' · '+r.payload.amount.toLocaleString('ko-KR')+'원')+' · '+(labels[r.state]??r.state));
   if(!isNote&&r.holdReason==='settlement-hold')add(a,'p','정산 확인·확정 중이라 전송하지 않았습니다. 기록은 기기에 남아 있으며 정산이 다시 열리면 전송할 수 있습니다.');
   if(!isNote)add(a,'small','기존 여행 가계부의 원본 지출입니다. 공동정산 사용 시 담당자가 별도로 분류합니다. 개인 전용 가계부는 아닙니다.');
   if(isNote){const details=add(a,'details');add(details,'summary','내가 작성한 메모 보기');add(details,'p',r.payload.memo);for(const p of r.payload.photos){const im=add(details,'img');im.src=p.image;im.alt='기기에 보관한 메모 사진';im.style.maxWidth='100%';}
    if(r.state==='conflict'){
     add(a,'p','앗! 다른 기기에서 먼저 수정했네요. 같은 수첩에 글을 쓰면 내용이 겹칠 수 있습니다. 내 메모는 보관 중입니다.');
     const compare=add(a,'button','현재 여행 메모 확인');compare.type='button';
     const current=add(a,'div');
     compare.onclick=async()=>{if(busy||!active()||!d.isConnected)return;busy=true;compare.disabled=true;
      try{const u=await api.session();if(u.uid!==scope.localId)throw Error('같은 계정으로 로그인해 주세요.');
       const note=await api.guideNotes.read(scope.tripId,r.recordId);
       const after=await api.session();if(!active()||!d.isConnected||after.uid!==scope.localId)return;
       current.replaceChildren();add(current,'strong','현재 여행 기록');add(current,'p',note.memo||'작성된 메모 없음');
       for(const p of note.photos){const im=add(current,'img');im.src=p.image;im.alt='현재 여행 메모 사진';im.style.maxWidth='100%';}
       add(current,'p','두 기록을 비교한 뒤 기존 메모 화면에서 필요한 내용을 합쳐 저장하세요. 여기서는 자동으로 덮어쓰지 않습니다.');
      }catch(e){if(active())status.textContent=e.message;}finally{busy=false;compare.disabled=false;}
     };
    }
    if(r.state==='confirmed'&&r.receipt?.sharePending)add(a,'p','여행 메모는 저장되었습니다. 초대 링크의 내용은 아직 확인하지 못했습니다. 기존 메모 화면의 공유 갱신을 눌러 주세요.');
   }
   if(['queued','conflict','rejected'].includes(r.state)){
    const archive=add(a,'button','기록 보관함으로 이동');archive.type='button';
    archive.onclick=async()=>{if(busy||!active()||!d.isConnected)return;
     if(!confirm('이 기록은 더 이상 자동 저장 대상이 아니며 기기 보관함에 남깁니다. 필요한 내용을 기존 여행 기록에 옮겼는지 확인해 주세요. 보관함으로 이동할까요?'))return;
     busy=true;archive.disabled=true;try{const u=await api.session();if(u.uid!==scope.localId||!active())return;await transitionDraft(scope,r.opId,'discarded',{expectedState:r.state});if(active()){status.textContent='기기 보관함에 보관했습니다.';d.dispatchEvent(new Event('tripoh-outbox-change'));await draw();}}catch(e){if(active())status.textContent=e.message;}finally{busy=false;archive.disabled=false;}
    };
   }
   if(!['queued','sending','uncertain'].includes(r.state))continue;
   const b=add(a,'button',r.state==='queued'?'서버 전송':'서버 저장 확인');b.type='button';
   b.onclick=async()=>{
    if(busy||!active()||!d.isConnected)return;
    if(r.state==='queued'&&!confirm(isNote?'이 메모와 사진을 여행 기록에 저장할까요? 초대 참가자에게도 보일 수 있습니다. 개인 정보가 없는지 확인해 주세요.':'이 지출을 여행 기록에 저장할까요?'))return;
    busy=true;b.disabled=true;status.textContent='서버 확인 중…';
    try{const v=await (isNote?(r.state==='queued'?sync.sendGuideNote(scope,r.opId,{allowPublish:true}):sync.reconcileGuideNote(scope,r.opId)):(r.state==='queued'?sync.sendExpense(scope,r.opId):sync.reconcileExpense(scope,r.opId)));if(active()){status.textContent=v.holdReason==='settlement-hold'?'정산 확인·확정 중 · 기기 보관':labels[v.state]??v.state;d.dispatchEvent(new Event('tripoh-outbox-change'));await draw();}}
    catch(e){if(active())status.textContent=e.message;}
    finally{busy=false;b.disabled=false;}
   };
  }
  const archived=rows.filter(r=>r.state==='discarded');
  if(archived.length){const shelf=add(out,'details');add(shelf,'summary','기기 보관함 · '+archived.length+'건');add(shelf,'p','더 이상 저장 대상이 아닌 보관 자료입니다. 기기 자료 삭제 시 잃을 수 있습니다.');
   for(const r of archived){const a=add(shelf,'article');add(a,'strong',r.kind==='guide-note-edit'?noteTitle(r.recordId):r.payload.place+' · '+r.payload.amount.toLocaleString('ko-KR')+'원');add(a,'p',r.payload.memo??'');for(const p of r.payload.photos??[]){const im=add(a,'img');im.src=p.image;im.alt='보관함 사진';im.style.maxWidth='100%';}}
  }
 }
 d.dataset.offlineSyncPanel='true';
 const update=()=>{if(d.open&&!busy)void draw().catch(e=>{if(active())status.textContent=e.message;});};
 d.addEventListener('toggle',update);d.addEventListener('tripoh-expense-sync',update);
 return d;
}
