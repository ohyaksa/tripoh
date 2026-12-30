// Isolated test command-line runner. Token is read from stdin, never argv,
// file, browser storage, or output. No service, deployment or production mode.
import {createFreshSafetyOperator} from '../src/fresh-safety-operator-local.mjs';
try{
 let input='';
 for await(const chunk of process.stdin){input+=chunk;if(Buffer.byteLength(input)>32768)throw Error('입력 크기 확인');}
 const {command,token,request}=JSON.parse(input);input='';
 if(typeof token!=='string'||!request||typeof request!=='object'||Array.isArray(request))throw Error('관리자 명령 입력 확인');
 const op=createFreshSafetyOperator({idToken:async()=>token});
 let result;
 switch(command){
  case 'provision-roster':result=await op.provisionRoster(request);break;
  case 'close-settlement':result=await op.closeSettlement(request);break;
  case 'delete-trip':result=await op.deleteTrip(request);break;
  case 'list-deletion-jobs':result=await op.listDeletionJobs();break;
  default:throw Error('허용되지 않은 관리자 명령');
 }
 // Only command result; never echo input or token.
 process.stdout.write(JSON.stringify({ok:true,result})+'\n');
}catch(error){
 // Do not expose arbitrary errors with request payload or credentials.
 const msg=typeof error?.message==='string'?error.message:'관리자 작업 실패';
 process.stderr.write(JSON.stringify({ok:false,error:msg.replace(/[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]*/g,'[token]').slice(0,180)})+'\n');
 process.exitCode=1;
}
