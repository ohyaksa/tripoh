// Node-only trusted REST transport. No browser import, arbitrary host, URLs,
// service account key, deploy or reset interface. Production pin is unarmed
// in development checkpoints. Loopback capability cannot target production.
import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {productionPin} from './g4-production-pin.mjs';
import {validateProductionPin,markerFor,DEMO_MARKER,markerMatches} from './g4-target.mjs';
const brand=new WeakSet(),err=()=>{throw Error('신뢰 DB 대상·전송 경계 확인');};
const noEmu=()=>{if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)err();};
const onlyEmu=()=>{if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')err();};
export function checkedRestPath(path){
 if(typeof path!=='string'||path.length>8192||!/^\/documents(?:$|[:/?])/.test(path)||/[\\#\r\n]/.test(path)||/\/\.\.?(?:\/|$|\?)/.test(path))err();
 const [stem]=path.split('?');if(!/^\/documents(?:\/[A-Za-z0-9_@.%-]+)*(?::(?:beginTransaction|batchGet|runQuery|commit|rollback|listCollectionIds))?$/.test(stem)||/%(?:2f|5c|2e)/i.test(stem))err();
 return path;
}
export function checkedTransport(t){if(!brand.has(t))err();return t;}
function make(marker,mode,guard,send,beforeCommit=null){
 const database='projects/'+marker.projectId+'/databases/'+marker.databaseId;
 const t=Object.freeze({marker,database,mode,async call(path,body,optional=false){
  guard();checkedRestPath(path);if(path==='/documents:commit'&&beforeCommit)await beforeCommit();
  return send('/v1/'+database+path,body,optional);
 }});brand.add(t);return t;
}
export function guardTrustedCommits(t,beforeCommit){
 checkedTransport(t);if(typeof beforeCommit!=='function')err();
 const out=Object.freeze({...t,async call(path,body,optional=false){checkedRestPath(path);if(path==='/documents:commit')await beforeCommit();return t.call(path,body,optional);}});brand.add(out);return out;
}
// Narrow capability: no mutation endpoint, even when ADC has owner rights.
export function guardTrustedReadOnly(t){
 checkedTransport(t);
 const out=Object.freeze({...t,async call(path,body,optional=false){
  checkedRestPath(path);
  if(path.endsWith(':listCollectionIds')){
   if(!body||typeof body!=='object'||Array.isArray(body)||!Number.isInteger(body.pageSize)||body.pageSize<1||body.pageSize>100||Object.keys(body).some(k=>!['pageSize','pageToken'].includes(k))||('pageToken' in body&&(typeof body.pageToken!=='string'||body.pageToken.length>8192)))err();
  }else if(body!==undefined||path.split('?')[0].includes(':'))err();
  return t.call(path,body,optional);
 }});brand.add(out);return out;
}
function wireRequest(request,hostname,port,path,body,optional,credential){
 return new Promise((resolve,reject)=>{
  const payload=body===undefined?undefined:JSON.stringify(body);
  if(payload&&Buffer.byteLength(payload)>9_000_000){reject(Error('요청 자료 한도'));return;}
  const req=request({hostname,port,path,method:payload===undefined?'GET':'POST',headers:{Authorization:'Bearer '+credential,'Content-Type':'application/json',...(payload?{'Content-Length':Buffer.byteLength(payload)}:{})},signal:AbortSignal.timeout(30000)},res=>{
   const chunks=[];let bytes=0;
   res.on('data',x=>{bytes+=x.length;if(bytes>40_000_000){req.destroy(Error('응답 자료 한도'));return;}chunks.push(x);});
   res.on('error',reject);res.on('end',()=>{try{
    if(optional&&res.statusCode===404){resolve(null);return;}
    if(res.statusCode<200||res.statusCode>=300)throw Error('신뢰 DB 요청 거부 '+res.statusCode);
    resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}'));
   }catch(e){reject(e);}});
  });req.on('error',reject);req.end(payload);
 });
}
export function createLoopbackTrustedTransport(){
 onlyEmu();return make(DEMO_MARKER,'loopback',onlyEmu,(p,b,o)=>wireRequest(httpRequest,'127.0.0.1',8787,p,b,o,'owner'));
}
export function createProductionTrustedTransport({pin,credential,confirmation}){
 noEmu();
 const fixed=markerFor(productionPin),expected=markerFor(validateProductionPin(pin));
 if(!markerMatches(expected,fixed)||JSON.stringify(validateProductionPin(pin))!==JSON.stringify(validateProductionPin(productionPin))||confirmation!=='REVIEWED_PIN_TRUSTED_HOST_ONLY'||typeof credential?.getAccessToken!=='function')err();
 // ADC OAuth bearer only; no emulator owner bearer or Firebase web ID token.
 return make(fixed,'production',noEmu,async(p,b,o)=>{
  const c=await credential.getAccessToken();if(typeof c?.access_token!=='string'||c.access_token.length<20||/[\r\n\s]/.test(c.access_token)||c.access_token.split('.').length===3||!Number.isFinite(c.expires_in)||c.expires_in<=0)err();
  return wireRequest(httpsRequest,'firestore.googleapis.com',443,p,b,o,c.access_token);
 });
}
