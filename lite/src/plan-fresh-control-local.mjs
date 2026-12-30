// Local trusted boundary: session supplied by host, never client-provided UID or method name.
import {publishFreshShare,revokeFreshShare,listFreshShares,listFreshParticipants,deleteFreshTrip,listFreshDeletionJobs} from './plan-fresh-authority-local.mjs';
import {provisionFreshLocalRoster,closeFreshLocalSettlement} from './plan-vnext-closure-local.mjs';
import {createLocalRestoreAuthority} from './plan-vnext-restore-local.mjs';
export function createFreshLocalControl({session,keyFile,deleteOptions}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||typeof session!=='function'||!keyFile)throw Error('격리 신뢰 환경 확인');
 const backup=createLocalRestoreAuthority({freshOnly:true,keyFile});
 const master=async()=>{const u=await session();if(u?.role!=='master'||!u.uid)throw Error('마스터만 가능');return u.uid;};
 const bind=fn=>async req=>fn({...req,masterUid:await master()});
 return Object.freeze({
  publishFreshShare:bind(publishFreshShare),revokeFreshShare:bind(revokeFreshShare),listFreshShares:bind(listFreshShares),
  listFreshParticipants:bind(listFreshParticipants),provisionFreshRoster:bind(provisionFreshLocalRoster),closeFreshSettlement:bind(closeFreshLocalSettlement),
  listFreshDeletionJobs:async()=>listFreshDeletionJobs({masterUid:await master()}),
  deleteFreshTrip:async req=>deleteFreshTrip({...req,masterUid:await master()},deleteOptions),
  exportFreshSnapshot:bind(backup.exportSnapshot),
  restoreFreshSnapshot:async req=>backup.restoreSnapshot({...req,targetTripId:backup.reserveTarget(),masterUid:await master()})
 });
}
