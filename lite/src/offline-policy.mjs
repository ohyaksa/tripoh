import {safeSummaryViews} from './segment-service-summary.mjs';
import {validKakaoPlaceUrl} from './core.mjs';
// V45 foundation. This is a device-local policy, not server authentication.
// Only call buildSnapshot after successful current server authorization and explicit preparation.
export const OFFLINE_WINDOW_MS=7*24*60*60*1000;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const safeTime=v=>Number.isSafeInteger(v)&&v>=0;
const text=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const rows=(v,limit)=>{if(!Array.isArray(v)||v.length>limit)throw Error('오프라인 자료 목록 확인');return v;};
function scopeKey(s){
 if(!s||!id(s.projectId)||!id(s.localId)||!id(s.tripId)||!['member','guest'].includes(s.kind))throw Error('오프라인 저장 범위 확인');
 // Guest localId/tripId are random local identifiers, never invite/share bearer credentials.
 return JSON.stringify([s.projectId,s.kind,s.localId,s.tripId]);
}
export function snapshotScopeKey(s){return scopeKey(s);}
export function projectOfflineFields(v){
 if(!v?.trip)throw Error('여행 자료 없음');
 // Conservative public-shaped projection for initial implementation; never persist raw
 // Firestore documents, bearer links, member rosters, auth state or arbitrary object keys.
 const trip={name:text(v.trip.name,160),region:text(v.trip.region,160),start:text(v.trip.start,10),end:text(v.trip.end,10),scope:text(v.trip.scope,16)};
 if(Number.isSafeInteger(v.trip.routeRevision)&&v.trip.routeRevision>0){
  trip.routeRevision=v.trip.routeRevision;trip.routeText=text(v.trip.routeText,180000);
 }
 if(!trip.name)throw Error('여행명 확인');
 const schedules=rows(v.schedules,2000).map(s=>({day:num(s.day),time:text(s.time,12),place:text(s.place,160),category:text(s.category,80),address:text(s.address,300),phone:text(s.phone,60),memo:text(s.memo,2000),...(validKakaoPlaceUrl(s.kakaoPlaceUrl)?{kakaoPlaceUrl:s.kakaoPlaceUrl}:{}),...(id(s.id)?{id:s.id,budget:num(s.budget),budgetCategory:text(s.budgetCategory,80)}:{})}));
 if(trip.routeRevision)for(const [index,row] of schedules.entries()){
  const s=v.schedules[index];
  if(id(s.destinationId)){
   row.destinationId=s.destinationId;row.visitId=id(s.visitId)?s.visitId:null;
   row.routePlace=text(s.routePlace,410);row.routeZone=text(s.routeZone,80);
  }
 }
 const notices=rows(v.notices,100).map(n=>({title:text(n.title,80),body:text(n.body,2000),date:text(n.date,20)}));
 const photos=rows(v.photos??[],100).map(p=>{
  if(!p||typeof p.image!=='string'||p.image.length>140000||!/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(p.image))throw Error('오프라인 사진 규격 확인');
  return {image:p.image,caption:text(p.caption,160)};
 });
 const notes=rows(v.notes??[],100).map(n=>({topic:text(n.id??n.topic,100),memo:text(n.memo,2000),photos:rows(n.photos??[],3).map(p=>{if(typeof p?.image!=='string'||p.image.length>140000||!/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(p.image))throw Error('메모 사진 규격 확인');return {image:p.image,...(Number.isInteger(p.width)&&Number.isInteger(p.height)&&p.width>=1&&p.height>=1&&p.width<=1600&&p.height<=1600?{width:p.width,height:p.height}:{})};}),...(Number.isSafeInteger(n.rev)&&n.rev>=1&&n.rev<2147483647?{rev:n.rev,checked:n.checked===true,published:n.published===true}:{})}));
 const expenseInput=v.expenseInput===true;
 return {trip,schedules,notices,photos,notes,expenseInput,noteInput:v.noteInput===true,...(v.serviceSummaries?.length?{serviceSummaries:safeSummaryViews(v.serviceSummaries)}:{})};
}
export function buildSnapshot({scope,authorizedAt,authorizationEndsAt=null,serverAuthorized,guestAccepted,data,now}){
 const key=scopeKey(scope);
 if(serverAuthorized!==true||(scope.kind==='guest'&&guestAccepted!==true))throw Error('온라인 권한 확인 필요');
 if(!safeTime(now)||!safeTime(authorizedAt)||authorizedAt>now||now-authorizedAt>=OFFLINE_WINDOW_MS)throw Error('온라인 확인 시각 오류');
 if(authorizationEndsAt!==null&&(!safeTime(authorizationEndsAt)||authorizationEndsAt<=now))throw Error('오프라인 이용 기간 종료');
 const expiresAt=Math.min(authorizedAt+OFFLINE_WINDOW_MS,authorizationEndsAt??Number.MAX_SAFE_INTEGER);
 const payload=projectOfflineFields({...data,expenseInput:scope.kind==='member'&&data?.expenseInput===true,noteInput:scope.kind==='member'&&data?.noteInput===true});
 if(scope.kind==='guest'){delete payload.serviceSummaries;delete payload.trip.routeRevision;delete payload.trip.routeText;for(const s of payload.schedules){delete s.destinationId;delete s.visitId;delete s.routePlace;delete s.routeZone;delete s.id;delete s.budget;delete s.budgetCategory;delete s.kakaoPlaceUrl;}for(const n of payload.notes){delete n.rev;delete n.checked;delete n.published;for(const p of n.photos){delete p.width;delete p.height;}}}
 return {schema:1,key,scope:{projectId:scope.projectId,kind:scope.kind,localId:scope.localId,tripId:scope.tripId},authorizedAt,expiresAt,lastObservedAt:now,payload};
}
export function checkSnapshot(snapshot,scope,now){
 let key;try{key=scopeKey(scope);}catch{return {ok:false,reason:'scope'};}
 if(!snapshot||snapshot.schema!==1||snapshot.key!==key)return {ok:false,reason:'scope'};
 try{if(scopeKey(snapshot.scope)!==key)return {ok:false,reason:'scope'};}catch{return {ok:false,reason:'scope'};}
 if(!safeTime(now)||!safeTime(snapshot.authorizedAt)||!safeTime(snapshot.lastObservedAt)||!safeTime(snapshot.expiresAt)||snapshot.expiresAt>snapshot.authorizedAt+OFFLINE_WINDOW_MS||snapshot.lastObservedAt<snapshot.authorizedAt||snapshot.expiresAt<=snapshot.authorizedAt)return {ok:false,reason:'metadata'};
 if(now<snapshot.lastObservedAt||now<snapshot.authorizedAt)return {ok:false,reason:'clock'};
 if(now>=snapshot.expiresAt)return {ok:false,reason:'expired'};
 return {ok:true,remainingMs:snapshot.expiresAt-now};
}

