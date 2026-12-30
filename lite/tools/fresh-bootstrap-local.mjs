// Trusted local demo owner, explicit invocation only. Never run on production.
import {bootstrapEmptyFreshLocal} from '../src/fresh-bootstrap-local.mjs';
try{
 let raw='';for await(const chunk of process.stdin){raw+=chunk;if(Buffer.byteLength(raw)>16384)throw Error('입력 크기 확인');}
 const v=JSON.parse(raw);raw='';
 if(!v||Array.isArray(v)||Object.keys(v).sort().join()!=='confirmation,expectedEmail,expectedUid,token')throw Error('허용된 최초 설정 입력 확인');
 const result=await bootstrapEmptyFreshLocal(v);
 process.stdout.write(JSON.stringify({ok:true,result})+'\n');
}catch{
 process.stderr.write(JSON.stringify({ok:false,error:'격리 최초 설정 거부 · 변경 여부 확인'})+'\n');process.exitCode=1;
}
