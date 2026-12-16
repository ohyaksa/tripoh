import {guideNoteData,validGuideKey} from './guide-notes.mjs';
import {validToken} from './core.mjs';
import {validImage} from './media-store.mjs';
export const MAX_PUBLIC_PHOTOS=20;
export function publicPhoto(v){if(!validImage(v,false))throw Error('공개 사진 규격 확인');return {image:v.image,width:v.width,height:v.height,caption:String(v.caption??'').slice(0,160)};}
export function tokenFrom(value){let t=String(value??'').trim();if(!validToken(t)){try{t=new URLSearchParams(new URL(t).hash.slice(1)).get('share');}catch{throw Error('공유 링크 확인');}}if(!validToken(t))throw Error('공유 링크 확인');return t;}
export function createShareStore({db,f,session,randomId}){
 const doc=(...p)=>db.doc(f,...p),root=t=>doc('sharedTrips',t),registry=t=>doc('shareRegistry',t),photo=(t,k)=>doc('sharedTrips',t,'publicPhotos',k);
 const requireMaster=async()=>{if((await session()).role!=='master')throw Error('마스터만 공유 관리 가능');};
 const keys=v=>Array.isArray(v?.photoKeys)?v.photoKeys.filter(validToken):[];
 return {
  async listForTrip(tripId){await requireMaster();if(!/^[A-Za-z0-9_-]{1,128}$/.test(tripId??''))throw Error('여행 선택 필요');const t=await db.getDocFromServer(doc('trips',tripId));if(!t.exists())throw Error('여행 없음');const r=await db.getDocsFromServer(db.query(db.collection(f,'shareRegistry'),db.where('tripId','==',tripId)));const rows=[];for(const x of r.docs){if(!validToken(x.id))continue;const s=await db.getDocFromServer(root(x.id));const d=s.exists()?s.data():null;rows.push({token:x.id,active:!!d&&d.active===true&&d.schema===2&&t.data().archived!==true&&x.data().epoch===(t.data().shareEpoch??0),updatedAt:d?.updatedAt??null,photoCount:Array.isArray(d?.photoKeys)?d.photoKeys.length:0});}return rows;},
  async listLegacyShares(){await requireMaster();const rows=await db.getDocsFromServer(db.query(db.collection(f,'sharedTrips'),db.where('schema','==',1),db.limit(101)));return {truncated:rows.size>100,rows:rows.docs.slice(0,100).map(x=>{const d=x.data();return {token:x.id,active:d.active===true,name:String(d.trip?.name??'제목 미확인').slice(0,160),start:String(d.trip?.start??'').slice(0,10),end:String(d.trip?.end??'').slice(0,10)};})};},
  async publish(snapshot,{tripId,photos=[],token=null,routeWrite=null}={}){
   await requireMaster();if(!/^[A-Za-z0-9_-]{1,128}$/.test(tripId??''))throw Error('서버 여행을 먼저 선택하세요.');
   if(snapshot?.schema!==1||!Array.isArray(photos)||photos.length>MAX_PUBLIC_PHOTOS)throw Error('공유 자료 확인');
   const refresh=token!==null,t=refresh?tokenFrom(token):randomId(),rows=photos.map(v=>({key:randomId(),data:publicPhoto(v)}));
   await db.runTransaction(f,async tx=>{
    const [reg,old,trip]=await Promise.all([tx.get(registry(t)),tx.get(root(t)),tx.get(doc('trips',tripId))]);
    if(!trip.exists()||trip.data().archived===true)throw Error('활성 서버 여행 없음');if((trip.data().routeWrite??null)!==routeWrite)throw Error('여행 경로가 변경되었습니다. 공개 내용을 다시 확인하세요.');
    const epoch=trip.data().shareEpoch??0;
    if(refresh){if(!reg.exists()||reg.data().tripId!==tripId||reg.data().epoch!==epoch||!old.exists()||old.data().schema!==2)throw Error('해당 여행의 활성 공유 링크가 아닙니다.');}
    else{if(reg.exists()||old.exists())throw Error('토큰 충돌');tx.set(registry(t),{tripId,epoch});}
    for(const k of keys(old.exists()?old.data():null))tx.delete(photo(t,k));
    for(const row of rows)tx.set(photo(t,row.key),row.data);
    tx.set(root(t),{...snapshot,schema:2,active:true,photoKeys:rows.map(r=>r.key),updatedAt:db.serverTimestamp()});
   });try{const notes=await db.getDocsFromServer(db.collection(f,'trips',tripId,'guideNotes'));for(const row of notes.docs){if(validGuideKey(row.id)&&row.data().published===true)await db.setDoc(doc('sharedTrips',t,'guideNotes',row.id),guideNoteData(row.data()));}}catch(e){throw Error('공유 링크는 발급되었으나 그룹대표 정보 갱신 실패 · 기존 링크 목록에서 확인하세요. '+e.message);}return t;
  },
  async revoke(value){await requireMaster();const t=tokenFrom(value);await db.runTransaction(f,async tx=>{const [reg,old]=await Promise.all([tx.get(registry(t)),tx.get(root(t))]);for(const k of keys(old.exists()?old.data():null))tx.delete(photo(t,k));if(old.exists())tx.delete(root(t));if(reg.exists())tx.delete(registry(t));});},
  async readShare(value){const t=tokenFrom(value),s=await db.getDocFromServer(root(t));if(!s.exists())return null;const d=s.data();if(d.active!==true)return null;return d;},
  async readGuideNotes(value){const t=tokenFrom(value);const rows=await db.getDocsFromServer(db.collection(f,'sharedTrips',t,'guideNotes'));return rows.docs.filter(x=>validGuideKey(x.id)&&x.data().published===true).map(x=>({id:x.id,...guideNoteData(x.data())}));},
  async readPhotos(value,manifest){const t=tokenFrom(value);if(manifest?.schema!==2)return [];const wanted=keys(manifest);if(wanted.length>MAX_PUBLIC_PHOTOS)throw Error('공유 사진 수 제한');return Promise.all(wanted.map(async k=>{const s=await db.getDocFromServer(photo(t,k));if(!s.exists())throw Error('공유 사진이 변경되었습니다. 새로고침하세요.');return publicPhoto(s.data());}));}
 };
}
