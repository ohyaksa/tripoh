// V46.2: explicit one-operation server synchronization, expense-create only.
// No background execution or automatic retry. UID/project and scope checked before writes.
import {listDrafts,transitionDraft} from './offline-queue.mjs';
import {snapshotScopeKey} from './offline-policy.mjs';
const denied=e=>['permission-denied','unauthenticated','failed-precondition'].includes(e?.code);
const classification=e=>e?.code==='conflict'?'conflict':denied(e)?'rejected':'uncertain';
export function createOfflineSync({api,projectId,queue={listDrafts,transitionDraft}}){
 async function getRow(scope,opId){
  if(scope?.kind!=='member'||scope.projectId!==projectId)throw Error('동기화 범위가 일치하지 않습니다.');
  const u=await api.session();
  if(!u?.uid||u.uid!==scope.localId||!['master','member'].includes(u.role))throw Error('동일 사용자로 온라인 인증 필요');
  const row=(await queue.listDrafts(scope)).find(x=>x.opId===opId);
  if(!row||row.partition!==snapshotScopeKey(scope)||row.kind!=='expense-create'||row.recordId!==row.opId)throw Error('지원하는 지출 작업이 없습니다.');
  return row;
 }
 async function finish(scope,row,expectedState,result){
  if(result?.status!=='confirmed'||result.recordId!==row.recordId)throw Object.assign(Error('서버 저장 미확인'),{code:'unavailable'});
  return queue.transitionDraft(scope,row.opId,'confirmed',{expectedState,serverReceipt:{opId:row.opId,recordId:row.recordId,verified:true}});
 }
 return {
  async sendExpense(scope,opId){
   const row=await getRow(scope,opId);
   if(row.state!=='queued')throw Error('대기 중인 작업만 전송 가능합니다.');
   await queue.transitionDraft(scope,opId,'sending',{expectedState:'queued'});
   let result;
   try{result=await api.travel.syncNewExpense(scope.tripId,row.payload,row.recordId,scope.localId);}
   catch(e){return queue.transitionDraft(scope,opId,classification(e),{expectedState:'sending'});}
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
   catch(e){const state=classification(e);return state==='uncertain'?row:queue.transitionDraft(scope,opId,state,{expectedState:'uncertain'});}
   // Missing remains uncertain; never auto-replay, because a previous request could commit late.
   if(result?.status!=='confirmed'||result.recordId!==row.recordId)return row;
   return finish(scope,row,'uncertain',result);
  }
 };
}
