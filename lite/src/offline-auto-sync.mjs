// TO-DEC-PWA-004 A: one foreground pass, expenses only, explicit session/trip checks.
import {pendingExpenseScopes,listDrafts} from './offline-queue.mjs?online=v46-7';
import {createOfflineSync} from './offline-sync.mjs';
import {snapshotScopeKey} from './offline-policy.mjs';
export async function autoSyncExpenses({api,projectId,uid,active=()=>true,queue={pendingExpenseScopes,listDrafts},sync=createOfflineSync({api,projectId})}){
 const report={confirmed:0,review:0,skippedTrips:0,interrupted:false};
 const allowed=async()=>{if(!active())return false;const u=await api.session();return active()&&u?.uid===uid&&['master','member'].includes(u.role);};
 if(!await allowed())return {...report,interrupted:true};
 const scopes=await queue.pendingExpenseScopes(projectId,uid);
 for(const scope of scopes){
  if(!active()){report.interrupted=true;break;}
  if(scope.kind!=='member'||scope.projectId!==projectId||scope.localId!==uid)continue;
  try{
   if(!await allowed()){report.interrupted=true;break;}
   const trip=await api.travel.getTripAccess(scope.tripId);
   if(trip.id!==scope.tripId||trip.archived===true||trip.status==='여행완료'){report.skippedTrips++;continue;}
  }catch{report.skippedTrips++;continue;}
  if(!active()){report.interrupted=true;break;}
  const rows=await queue.listDrafts(scope);
  for(const row of rows){
   if(!active()){report.interrupted=true;break;}
   if(row.kind!=='expense-create'||row.recordId!==row.opId||row.partition!==snapshotScopeKey(scope)||!['queued','uncertain'].includes(row.state))continue;
   try{
    if(!await allowed()){report.interrupted=true;break;}
    const result=await (row.state==='queued'?sync.sendExpense(scope,row.opId,{active}):sync.reconcileExpense(scope,row.opId));
    if(result.state==='confirmed')report.confirmed++;
    else {report.review++;if(result.state==='uncertain'){report.interrupted=true;break;}if(result.state==='queued'&&result.holdReason==='settlement-hold'){report.skippedTrips++;break;}}
   }catch{report.review++;report.interrupted=true;break;}
  }
  if(report.interrupted)break;
 }
 return report;
}
// One pass after verified login or actual online event. No interval, no background sync.
// If hidden/offline defer until foreground; repeated triggers while running are coalesced.
export function mountExpenseAutoSync({api,projectId,uid,active=()=>true,onStatus=()=>{},onFinished=()=>{},run=autoSyncExpenses}){
 let disposed=false,running=false,pending=true;
 const live=()=>!disposed&&active();
 const ready=()=>live()&&!document.hidden&&navigator.onLine!==false;
 async function kick(){
  if(!pending||running||!ready())return;
  pending=false;running=true;
  try{const report=await run({api,projectId,uid,active:ready});
   if(live()){
    if(report.confirmed||report.review||report.skippedTrips||report.interrupted)onStatus('지출 자동 저장 '+report.confirmed+'건 · 확인 필요 '+report.review+'건'+(report.skippedTrips?' · 이용 확인 필요 여행 '+report.skippedTrips+'개':'')+(report.interrupted?' · 자동 저장 일시 중지':''));
    onFinished(report);
   }
  }catch{if(live())onStatus('자동 저장을 확인하지 못했습니다. 여행의 미전송 기록을 확인해 주세요.');}
  finally{running=false;if(pending&&ready())void kick();}
 }
 function online(){pending=true;void kick();}
 function visibility(){if(!document.hidden)void kick();}
 window.addEventListener('online',online);document.addEventListener('visibilitychange',visibility);
 void kick();
 return {stop(){disposed=true;pending=false;window.removeEventListener('online',online);document.removeEventListener('visibilitychange',visibility);},request(){pending=true;void kick();}};
}
