// Explicit B exception, local demo only. No SDK browser import, no HTTP server,
// no production IAM, no user-supplied project or endpoint. Host ID token verified.
import {verifyLocalMasterIdToken} from './plan-fresh-auth-local.mjs';
import {createLocalRestoreAuthority} from './plan-vnext-restore-local.mjs';
export function createFreshBackupOperator({idToken,keyFile}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||typeof idToken!=='function'||typeof keyFile!=='string'||!keyFile)throw Error('백업 관리자 격리 환경 확인');
 const backup=createLocalRestoreAuthority({freshOnly:true,keyFile,replayProtection:true,requireGeneration:true});
 const who=async()=>verifyLocalMasterIdToken(await idToken());
 return Object.freeze({
  async exportSnapshot({sourceTripId,pass,confirmation}){if(confirmation!=='EXPORT_TRUSTED_BACKUP')throw Error('백업 확인');const u=await who();return backup.exportSnapshot({sourceTripId,pass,masterUid:u.uid});},
  async restoreSnapshot({sourceTripId,pass,envelope,confirmation}){if(confirmation!=='RESTORE_NEW_LOCKED_TRIP')throw Error('복원 확인');const u=await who();return backup.restoreSnapshot({sourceTripId,pass,envelope,confirmation,targetTripId:backup.reserveTarget(),masterUid:u.uid});}
 });
}
