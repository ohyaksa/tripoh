// G3-011 A extension: isolated trusted host, zero browser/Admin credential surface.
// This is NOT a production IAM/credential provisioner or remote HTTP API.
import {verifyLocalMasterIdToken} from './plan-fresh-auth-local.mjs';
import {provisionFreshOperatorRoster,closeFreshOperatorSettlement} from './plan-vnext-closure-local.mjs';
import {deleteFreshTrip,listFreshDeletionJobs} from './plan-fresh-authority-local.mjs';
export function createFreshSafetyOperator({idToken,deleteOptions={}}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||typeof idToken!=='function')throw Error('관리자 격리 환경 확인');
 const who=async()=>(await verifyLocalMasterIdToken(await idToken())).uid;
 const {batchSize=180,maxBatches=20}=deleteOptions;
 return Object.freeze({
  async provisionRoster({tripId,epoch,participants,treasurerId='',confirmation}){
   if(confirmation!=='PROVISION_VERIFIED_ROSTER')throw Error('실제 참가자 지정 확인');
   return provisionFreshOperatorRoster({tripId,epoch,participants,treasurerId,masterUid:await who()});
  },
  async closeSettlement({tripId,epoch,opId,expectedRevision,confirmation,offlineConfirmed}){
   if(confirmation!=='CONFIRM_GROUP_SETTLEMENT'||offlineConfirmed!==true||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('모든 참가자 미전송 자료 및 실제 정산 확인');
   return closeFreshOperatorSettlement({tripId,epoch,opId,expectedRevision,masterUid:await who()});
  },
  async deleteTrip({tripId,epoch,tripName,confirmation,secondConfirmation}){
   if(confirmation!=='DELETE_TRIP'||secondConfirmation!=='PERMANENT_DELETE')throw Error('영구삭제 두 번 확인');
   return deleteFreshTrip({tripId,epoch,tripName,confirmation,secondConfirmation,masterUid:await who()},{batchSize,maxBatches,strict:true,authorize:who});
  },
  async listDeletionJobs(){return listFreshDeletionJobs({masterUid:await who(),strict:true});}
 });
}
