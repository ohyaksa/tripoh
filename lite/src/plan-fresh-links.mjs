// Fresh capability and private photo API. Rules enforce the same scope independently.
import {expandPublicSchedules} from './fresh-share-schedules.mjs';
import {assertFreshPlanConnection} from './plan-vnext-store.mjs';
const key=x=>{if(typeof x!=='string'||!/^[a-f0-9]{48}$/.test(x))throw Error('링크 ID 확인');return x;};
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
export function createFreshLinks({db,f,session}){
 assertFreshPlanConnection(f);
 const ref=(...p)=>db.doc(f,...p),read=async(...p)=>{const s=await db.getDocFromServer(ref(...p));if(!s.exists())throw Error('자료 없음');return s.data();};
 const master=async()=>{if((await session())?.role!=='master')throw Error('마스터만 가능');};
 async function createGuestInvite(t,shareToken,name){await master();const tr=await read('trips',t);if(typeof name!=='string'||!name.trim()||name.length>80)throw Error('게스트 이름 확인');const k=token();await db.setDoc(ref('guestInvites',k),{tripId:t,shareToken:key(shareToken),participantId:token(),name:name.trim(),active:true,epoch:tr.shareEpoch??0,freshEpoch:tr.freshEpoch});return k;}
 async function acceptGuestInvite(k){k=key(k);await db.updateDoc(ref('guestInvites',k),{acceptedAt:db.serverTimestamp()});return read('guestInvites',k);}
 async function revokeGuestInvite(k){await master();return db.updateDoc(ref('guestInvites',key(k)),{active:false});}
 async function saveTripPhoto(t,photo,photoId=token()){await master();key(photoId);const {image,width,height,caption=''}=photo;if(typeof image!=='string'||image.length>140000||!/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image)||![width,height].every(n=>Number.isInteger(n)&&n>=1&&n<=800)||typeof caption!=='string'||caption.length>160)throw Error('사진 형식 또는 크기 확인');await db.setDoc(ref('planVNextTrips',t,'media',photoId),{image,width,height,caption});return photoId;}
 async function readTripPhotos(t){const a=await db.getDocsFromServer(db.collection(f,'planVNextTrips',t,'media'));return a.docs.map(d=>({id:d.id,...d.data()}));}
 async function deleteTripPhoto(t,k){await master();return db.deleteDoc(ref('planVNextTrips',t,'media',key(k)));}
 return Object.freeze({createGuestInvite,acceptGuestInvite,revokeGuestInvite,readGuestInvite:k=>read('guestInvites',key(k)),readSharedTrip:async k=>{k=key(k);const v=await read('sharedTrips',k);if(v.stageVersion!==1)return v;if(!v.active||v.revoked)throw Error('공유 종료');const a=await db.getDocsFromServer(db.collection(f,'sharedTrips',k,'publicSchedules'));const latest=await read('sharedTrips',k);if(!latest.active||latest.revoked)throw Error('공유 종료');return {...latest,schedules:expandPublicSchedules(a.docs.map(d=>d.data()),latest.trip)};},readSharedPhoto:(k,p)=>read('sharedTrips',key(k),'publicPhotos',key(p)),saveTripPhoto,readTripPhotos,deleteTripPhoto,readGuestMenu:(t,k,i)=>read('planVNextTrips',t,'guestMenus',key(k),'items',i),listGuestMenus:async(t,k)=>(await db.getDocsFromServer(db.collection(f,'planVNextTrips',t,'guestMenus',key(k),'items'))).docs.map(d=>({id:d.id,...d.data()})),saveGuestOrder:(t,k,i,qty)=>db.setDoc(ref('planVNextTrips',t,'guestOrders',key(k),'items',i),{qty})});
}
