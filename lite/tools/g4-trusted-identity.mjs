// Host-only independent identity/target preflight. No writes, no credentials
// loaded here. A later approved trusted host must provide official Admin SDK
// instances via pinned project and ADC (never emulator/owner bearer).
import {validateProductionPin,markerFor,markerMatches} from '../src/g4-target.mjs';
const reject=()=>{throw Error('현재 운영 Google 관리자·세대·대상 확인 실패');};
export function createTrustedIdentityPreflight({pin,adminAuth,firestore,expectedMasterUid,expectedMasterEmail}){
 const p=validateProductionPin(pin),target=markerFor(p);
 if(process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.FIRESTORE_EMULATOR_HOST||!expectedMasterUid||!expectedMasterEmail||adminAuth?.app?.options?.projectId!==target.projectId||firestore?.projectId!==target.projectId||firestore?.databaseId!=='(default)')reject();
 const read=async path=>{const s=await firestore.doc(path).get();return s.exists?s.data():null;};
 async function verifyIdentity(token){
  if(typeof token!=='string'||!token||token.length>8192)reject();
  const c=await adminAuth.verifyIdToken(token,true);
  if(c.uid!==expectedMasterUid||c.sub!==expectedMasterUid||c.aud!==target.projectId||c.iss!=='https://securetoken.google.com/'+target.projectId||c.firebase?.sign_in_provider!=='google.com'||c.email_verified!==true||c.email!==expectedMasterEmail)reject();
  const u=await adminAuth.getUser(c.uid);
  if(u.uid!==c.uid||u.disabled||u.emailVerified!==true||u.email!==c.email||!u.providerData?.some(x=>x.providerId==='google.com'))reject();
  return c.uid;
 }
 return Object.freeze({
  // Existing master check BEFORE reset; never grants write capability.
  async verifyExistingMaster(token){
   const uid=await verifyIdentity(token),master=await read('system/master');
   if(master?.uid!==uid)reject();
   return Object.freeze({uid,role:'master',target,readOnly:true,phase:'before-reset'});
  },
  async verify(token){
   const uid=await verifyIdentity(token);
   const [marker,master]=await Promise.all([read('system/freshGeneration'),read('system/master')]);
   if(!markerMatches(marker,target)||master?.uid!==uid)reject();
   return Object.freeze({uid,role:'master',target,readOnly:true});
  }
 });
}
// Keep only genuine authorization records; no travel collections or Auth user deletion.
// This produces a classification, never creates/updates/deletes a document.
export function classifyExistingPath(path){
 if(typeof path!=='string'||path.split('/').length%2!==0||path.split('/').some(x=>!x||x==='.'||x==='..'))return 'unknown-stop';
 if(/^system\/master$/.test(path)||/^(members|groups)\/[^/]+$/.test(path))return 'authorization-preserve-review';
 if(/^(trips|planVNextTrips|sharedTrips|shareRegistry|guestInvites)\/[^/]+(?:\/[^/]+\/[^/]+)*$/.test(path))return 'travel-test-review';
 return 'unknown-stop';
}
