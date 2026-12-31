// Trusted owner workstation only. Production initialization is explicit,
// unarmed in checkpoint; no HTTP server, deploy, or whole database reset.
import {productionPin} from '../src/g4-production-pin.mjs';
import {markerFor,markerMatches,validateProductionPin} from '../src/g4-target.mjs';
import {createProductionTrustedTransport,checkedTransport,guardTrustedCommits,guardTrustedReadOnly} from '../src/plan-trusted-transport.mjs';
import {createTrustedIdentityPreflight} from './g4-trusted-identity.mjs';
import {createTrustedClosureAdapter} from '../src/plan-vnext-closure-local.mjs';
import {createTrustedDeletionAuthority} from '../src/plan-fresh-authority-local.mjs';
import {createTrustedRestoreAuthority} from '../src/plan-vnext-restore-local.mjs';
import {createFirstRunBootstrap} from './g4-first-run.mjs';
import {serializeFreshAdminRequest} from '../src/fresh-admin-request.mjs';
const fail=()=>{throw Error('신뢰 관리자·운영 대상·요청 확인');};
const id=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,80}$/.test(x);
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
export function createTrustedHostOperator({transport,verify,keyFile,deleteOptions={}}){
 checkedTransport(transport);if(typeof verify!=='function')fail();
 async function who(){const v=await verify();if(v?.role!=='master'||!id(v.uid)||!markerMatches(v.target,transport.marker))fail();return v.uid;}
 async function run(req,fn){const uid=await who(),t=guardTrustedCommits(transport,async()=>{if(await who()!==uid)fail();});return fn(t,uid,req);}
 const valid=(command,request)=>{serializeFreshAdminRequest({command,request});return request;};
 return Object.freeze({
  provisionRoster:async r=>run(valid('provision-roster',r),(t,u,r)=>createTrustedClosureAdapter(t,r.epoch).provisionRoster(r.tripId,u,r.participants,r.treasurerId)),
  closeSettlement:async r=>run(valid('close-settlement',r),(t,u,r)=>createTrustedClosureAdapter(t,r.epoch).closeSettlement(r.tripId,u,r.opId,r.expectedRevision)),
  deleteTrip:async r=>run(valid('delete-trip',r),(t,u,r)=>createTrustedDeletionAuthority(t).deleteTrip({...r,masterUid:u},{batchSize:deleteOptions.batchSize??180,maxBatches:deleteOptions.maxBatches??20,authorize:who})),
  listDeletionJobs:()=>run(null,(t,u)=>createTrustedDeletionAuthority(t).listDeletionJobs(u)),
  initializeGroupGuard:async r=>{if(!keys(r,['groupId','groupName','generation','confirmation'])||r.confirmation!=='INITIALIZE_GROUP_GUARD')fail();return run(r,(t,u,r)=>createTrustedDeletionAuthority(t).initializeGroupGuard({...r,masterUid:u}));},
  deleteGroup:async r=>run(valid('delete-group',r),(t,u,r)=>createTrustedDeletionAuthority(t).deleteGroup({...r,masterUid:u})),
  async exportSnapshot(r){if(!keys(r,['sourceTripId','pass','confirmation'])||!id(r.sourceTripId)||r.confirmation!=='EXPORT_TRUSTED_BACKUP'||typeof r.pass!=='string'||!keyFile)fail();return run(r,(t,u,r)=>createTrustedRestoreAuthority(t,{keyFile}).exportSnapshot({...r,masterUid:u}));},
  async restoreSnapshot(r){if(!keys(r,['sourceTripId','pass','envelope','confirmation'])||!id(r.sourceTripId)||r.confirmation!=='RESTORE_NEW_LOCKED_TRIP'||typeof r.pass!=='string'||!r.envelope||!keyFile)fail();return run(r,(t,u,r)=>{const a=createTrustedRestoreAuthority(t,{keyFile});return a.restoreSnapshot({...r,targetTripId:a.reserveTarget(),masterUid:u});});}
 });
}
// No SDK loaded until the approved pin is compiled into the trusted host and
// explicit activation is supplied. Uses ADC; no key JSON or owner bearer.
async function openHost({confirmation,expectedMasterUid,expectedMasterEmail,idToken,keyFile},readOnly){
 const pin=validateProductionPin(productionPin),marker=markerFor(pin);
 if(confirmation!=='REVIEWED_PIN_TRUSTED_HOST_ONLY'||typeof idToken!=='function'||!id(expectedMasterUid)||typeof expectedMasterEmail!=='string'||!expectedMasterEmail.includes('@')||process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)fail();
 const [{initializeApp,applicationDefault,deleteApp},{getAuth}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth')]);
 const credential=applicationDefault(),app=initializeApp({projectId:marker.projectId,credential},'tripoh-owner-'+marker.generation);
 try{
 const raw=createProductionTrustedTransport({pin,credential,confirmation}),transport=readOnly?guardTrustedReadOnly(raw):raw,adminAuth=getAuth(app);
 // Only exact REST read of master and generation; same pinned transport as ops.
 const firestore={projectId:marker.projectId,databaseId:'(default)',doc(path){
  if(!['system/master','system/freshGeneration'].includes(path))fail();
  return {async get(){const d=await transport.call('/documents/'+path,undefined,true);return {exists:!!d,data:()=>Object.fromEntries(Object.entries(d?.fields??{}).map(([k,v])=>[k,v.stringValue]))};}};
 }};
 const identity=createTrustedIdentityPreflight({pin,adminAuth,firestore,expectedMasterUid,expectedMasterEmail});
 const verifyExistingMaster=async()=>identity.verifyExistingMaster(await idToken()),bootstrap=createFirstRunBootstrap({transport,verifyExistingMaster});
 if(readOnly)return Object.freeze({verifyExistingMaster,inspectReset:()=>bootstrap.inspectReset(),close:()=>deleteApp(app)});
 const operator=createTrustedHostOperator({transport,verify:async()=>identity.verify(await idToken()),keyFile});
 return Object.freeze({operator,verifyExistingMaster,bootstrap,close:()=>deleteApp(app)});
 }catch(e){await deleteApp(app);throw e;}
}

export const openProductionTrustedHost=options=>openHost(options,false);
export const openProductionReadOnlyHost=options=>openHost(options,true);
