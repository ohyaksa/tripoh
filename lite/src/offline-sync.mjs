// V46.7: verified single-operation synchronization. Automatic orchestration is expense-only.
// No background execution or blind retry. UID/project and scope checked before writes.
import {listDrafts,transitionDraft} from './offline-queue.mjs';
import {snapshotScopeKey} from './offline-policy.mjs';
const denied=e=>['permission-denied','unauthenticated','failed-precondition'].includes(e?.code);
const classification=e=>e?.code==='conflict'?'conflict':denied(e)?'rejected':'uncertain';
export function createOfflineSync({api,projectId,queue={listDrafts,transitionDraft}}){
 async function getRow(scope,opId,kind='expense-create'){
  if(scope?.kind!=='member'||scope.projectId!==projectId)throw Error('동기화 범위가 일치하지 않습니다.');
  const u=await api.session();
  if(!u?.uid||u.uid!==scope.localId||!['master','member'].includes(u.role))throw Error('동일 사용자로 온라인 인증 필요');
  const row=(await queue.listDrafts(scope)).find(x=>x.opId===opId);
  if(!row||row.partition!==snapshotScopeKey(scope)||row.kind!==kind||(kind==='expense-create'&&row.recordId!==row.opId))throw Error('지원하는 지출 작업이 없습니다.');
  return row;
 }
 async function finish(scope,row,expectedState,result){
  if(result?.status!=='confirmed'||result.recordId!==row.recordId)throw Object.assign(Error('서버 저장 미확인'),{code:'unavailable'});
  return queue.transitionDraft(scope,row.opId,'confirmed',{expectedState,serverReceipt:{opId:row.opId,recordId:row.recordId,verified:true,...(row.kind==='guide-note-edit'?{sharePending:result.sharePending===true}:{})}});
 }
 return {
  async sendGuideNote(scope,opId,{allowPublish=false}={}){
   const row=await getRow(scope,opId,'guide-note-edit');
   if(row.state!=='queued')throw Error('대기 중인 메모만 저장할 수 있습니다.');
   await queue.transitionDraft(scope,opId,'sending',{expectedState:'queued'});
   let result;
   try{result=await api.guideNotes.syncOfflineNote(scope.tripId,row.recordId,row.payload,row.baseRev,scope.localId,{allowPublish});}
   catch(e){
    // No transaction write when the explicit publication gate fails.
    const next=e?.code==='publication-consent'?'queued':classification(e);
    const saved=await queue.transitionDraft(scope,opId,next,{expectedState:'sending',...(next==='queued'?{noWriteReason:'publication-consent'}:{})});
    if(next==='queued')throw e;
    return saved;
   }
   if(result?.status!=='confirmed'||result.recordId!==row.recordId)return queue.transitionDraft(scope,opId,'uncertain',{expectedState:'sending'});
   return finish(scope,row,'sending',result);
  },
  async reconcileGuideNote(scope,opId){
   let row=await getRow(scope,opId,'guide-note-edit');
   if(row.state==='sending')row=await queue.transitionDraft(scope,opId,'uncertain',{expectedState:'sending'});
   if(row.state!=='uncertain')throw Error('저장 확인이 필요한 메모만 조회할 수 있습니다.');
   let result;
   try{result=await api.guideNotes.syncOfflineNote(scope.tripId,row.recordId,row.payload,row.baseRev,scope.localId,{verifyOnly:true});}
   catch(e){const state=classification(e);return state==='conflict'?queue.transitionDraft(scope,opId,state,{expectedState:'uncertain'}):row;}
   if(result?.status!=='confirmed'||result.recordId!==row.recordId)return row;
   return finish(scope,row,'uncertain',result);
  },
  async sendExpense(scope,opId,{active=()=>true}={}){
   const row=await getRow(scope,opId);
   if(row.state!=='queued'||!active())throw Error('대기 중인 작업 및 현재 이용 범위를 확인하세요.');
   await queue.transitionDraft(scope,opId,'sending',{expectedState:'queued'});
   let result;
   try{if(!active())throw Object.assign(Error('자동 저장이 중지되었습니다.'),{code:'unavailable'});result=await api.travel.syncNewExpense(scope.tripId,row.payload,row.recordId,scope.localId,{active});}
   catch(e){if(e?.code==='settlement-hold')return queue.transitionDraft(scope,opId,'queued',{expectedState:'sending',noWriteReason:'settlement-hold'});return queue.transitionDraft(scope,opId,classification(e),{expectedState:'sending'});}
   // Keep "sending" on local persistence failure; reconcile on next explicit action.
   if(result?.status!=='confirmed'||result.recordId!==row.recordId)return queue.transitionDraft(scope,opId,'uncertain',{expectedState:'sending'});
   return finish(scope,row,'sending',result);
  },
  async reconcileExpense(scope,opId){
   let row=await getRow(scope,opId);
   if(row.state==='sending')row=await queue.transitionDraft(scope,opId,'uncertain',{expectedState:'sending'});
   if(row.state!=='uncertain')throw Error('저장 결과 미확인 작업만 조회할 수 있습니다.');
   let result;
   try{result=await api.travel.syncNewExpense(scope.tripId,row.payload,row.recordId,scope.localId,{verifyOnly:true});}
   catch(e){const state=classification(e);return state==='conflict'?queue.transitionDraft(scope,opId,state,{expectedState:'uncertain'}):row;}
   // Missing remains uncertain; never auto-replay, because a previous request could commit late.
   if(result?.status!=='confirmed'||result.recordId!==row.recordId)return row;
   return finish(scope,row,'uncertain',result);
  }
 };
}
