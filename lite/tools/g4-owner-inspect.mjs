// Read-only owner entry point. Never print tokens, UID/email or document fields.
import {openProductionReadOnlyHost} from './g4-trusted-host.mjs';
let h;
try{
 let raw='';for await(const chunk of process.stdin){raw+=chunk;if(Buffer.byteLength(raw)>16000)throw Error('input limit');}
 const v=JSON.parse(raw);raw='';
 const keys=['confirmation','expectedMasterUid','expectedMasterEmail','token'];
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||!keys.every(k=>typeof v[k]==='string'&&v[k]))throw Error('input shape');
 if(v.confirmation!=='REVIEWED_PIN_TRUSTED_HOST_ONLY')throw Error('read-only confirmation');
 h=await openProductionReadOnlyHost({confirmation:v.confirmation,expectedMasterUid:v.expectedMasterUid,expectedMasterEmail:v.expectedMasterEmail,idToken:async()=>v.token});
 const result=await h.inspectReset();
 // Exact path details are private to the trusted owner. Default output contains counts+digest only.
 process.stdout.write(JSON.stringify({ok:true,readOnly:true,counts:result.counts,resetCandidates:result.resetCandidates,masterReplaced:result.masterReplaced,inventoryDigest:result.inventoryDigest})+'\n');
}catch{process.stderr.write(JSON.stringify({ok:false,error:'read-only owner inspection rejected'})+'\n');process.exitCode=1;}
finally{await h?.close();}
