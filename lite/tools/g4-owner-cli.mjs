// Trusted local console. Credentials/input are stdin; output only verified result.
// No whole database deletion, deploy, arbitrary paths or HTTP server.
import {openProductionTrustedHost} from './g4-trusted-host.mjs';
let h;
try{
 let raw='';for await(const chunk of process.stdin){raw+=chunk;if(Buffer.byteLength(raw)>8_000_000)throw Error('입력 한도');}
 const input=JSON.parse(raw);raw='';
 if(!input||typeof input.token!=='string'||!input.token||!input.request||typeof input.request!=='object'||Array.isArray(input.request))throw Error('입력 형식');
 const {command,token,request,expectedMasterUid,expectedMasterEmail,confirmation}=input;
 const commands=['verify-existing-master','inspect-reset','inspect-bootstrap','seed-generation','provision-roster','close-settlement','delete-trip','delete-group','initialize-group-guard','list-deletion-jobs','export-snapshot','restore-snapshot'];
 if(!commands.includes(command))throw Error('허용되지 않은 관리자 명령');
 h=await openProductionTrustedHost({confirmation,expectedMasterUid,expectedMasterEmail,idToken:async()=>token,keyFile:process.env.TRIPOH_BACKUP_KEY_FILE});
 const calls={'verify-existing-master':()=>h.verifyExistingMaster(),'inspect-reset':()=>h.bootstrap.inspectReset(),'inspect-bootstrap':()=>h.bootstrap.inspect(),'seed-generation':()=>h.bootstrap.seed(request),'provision-roster':()=>h.operator.provisionRoster(request),'close-settlement':()=>h.operator.closeSettlement(request),'delete-trip':()=>h.operator.deleteTrip(request),'delete-group':()=>h.operator.deleteGroup(request),'initialize-group-guard':()=>h.operator.initializeGroupGuard(request),'list-deletion-jobs':()=>h.operator.listDeletionJobs(),'export-snapshot':()=>h.operator.exportSnapshot(request),'restore-snapshot':()=>h.operator.restoreSnapshot(request)};
 const result=await calls[command]();process.stdout.write(JSON.stringify({ok:true,result})+'\n');
}catch{process.stderr.write(JSON.stringify({ok:false,error:'관리자 안전 확인 또는 실행 실패 · 승인 범위와 대상 확인 후 재시도'})+'\n');process.exitCode=1;}
finally{await h?.close();}
