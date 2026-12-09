import {validToken} from './core.mjs';
import {quantity} from './menu-store.mjs';
const id=v=>{if(typeof v!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(v))throw Error('자료 ID 확인');return v;};
const token=v=>{if(!validToken(v))throw Error('개인 초대 링크 확인');return v;};
export function guestName(v){const s=String(v??'').trim();if(!s||s.length>80)throw Error('참여자 이름 1~80자 입력');return s;}
export const guestOrderId=v=>'guest:'+token(v);
export function mergeGuestOrders(items,guests){return items.map(i=>({...i,orders:[...i.orders,...guests.flatMap(g=>g.orders.filter(o=>o.id===i.id).map(o=>({id:guestOrderId(g.participantId),name:g.name,qty:quantity(o.qty)})))]}));}
export function createGuestStore({db,f,session,randomId}){
 const doc=(...p)=>db.doc(f,...p),col=(...p)=>db.collection(f,...p),read=async r=>{const s=await db.getDocFromServer(r);return s.exists()?s.data():null;},list=async r=>(await db.getDocsFromServer(r)).docs.map(x=>({...x.data(),id:x.id}));
 const invite=t=>doc('guestInvites',token(t)),orders=(t,s)=>col('guestInvites',token(t),'menuOrders',id(s),'items'),order=(t,s,i)=>doc('guestInvites',token(t),'menuOrders',id(s),'items',id(i)),catalog=(share,s)=>doc('sharedTrips',token(share),'guestMenus',id(s));
 async function master(){if((await session()).role!=='master')throw Error('마스터만 가능');}
 async function tripInvites(t){return list(db.query(col('guestInvites'),db.where('tripId','==',id(t))));}
 async function shareForTrip(t,share){const [reg,root,trip]=await Promise.all([read(doc('shareRegistry',token(share))),read(doc('sharedTrips',token(share))),read(doc('trips',id(t)))]);if(!reg||!root||root.schema!==2||!root.active||!trip||trip.archived||trip.status==='여행완료'||reg.tripId!==t||reg.epoch!==(trip.shareEpoch??0))throw Error('해당 여행의 활성 공유 링크가 필요합니다.');return trip;}
 async function publishMenu(t,share,s){const [schedule,menu]=await Promise.all([read(doc('trips',id(t),'schedules',id(s))),read(doc('trips',t,'menus',s))]);const ref=catalog(share,s);if(!schedule||schedule.archived||!['식당','카페/간식'].includes(schedule.budgetCategory)||!menu){await db.deleteDoc(ref);return;}
  const items=await list(col('trips',t,'menus',s,'items'));if(items.length>100)throw Error('공유 메뉴는 식당당 최대 100개입니다.');
  await db.setDoc(ref,{place:schedule.place,day:schedule.day,time:schedule.time,open:menu.open===true,items:items.map(i=>({id:i.id,name:i.name,price:i.price,enabled:i.enabled===true}))});}
 async function sync(t,share){await shareForTrip(t,share);const [schedules,existing]=await Promise.all([list(col('trips',id(t),'schedules')),list(col('sharedTrips',token(share),'guestMenus'))]);const food=schedules.filter(s=>!s.archived&&['식당','카페/간식'].includes(s.budgetCategory));if(food.length>100)throw Error('공유 식당 일정은 최대 100개입니다.');const keep=new Set(food.map(s=>s.id));for(const e of existing)if(!keep.has(e.id))await db.deleteDoc(catalog(share,e.id));for(const s of food)await publishMenu(t,share,s.id);}
 const api={
  combine:mergeGuestOrders,
  async listForTrip(t){await master();const [rows,trip]=await Promise.all([tripInvites(t),read(doc('trips',id(t)))]);const shares=new Map();await Promise.all([...new Set(rows.filter(x=>x.active).map(x=>x.shareToken))].map(async share=>{const [reg,root]=await Promise.all([read(doc('shareRegistry',token(share))),read(doc('sharedTrips',token(share)))]);shares.set(share,{reg,root});}));return rows.map(x=>{const link=shares.get(x.shareToken),active=x.active===true&&!!trip&&!trip.archived&&x.epoch===(trip.shareEpoch??0)&&link?.reg?.tripId===t&&link.reg.epoch===x.epoch&&link?.root?.schema===2&&link.root.active===true;return {token:x.id,participantId:x.participantId,name:x.name,active,revocable:x.active===true,acceptedAt:x.acceptedAt??null,shareToken:x.shareToken};});},
  async issue(t,share,name){await master();name=guestName(name);const trip=await shareForTrip(t,share);const prior=await tripInvites(t);if(prior.length>=50)throw Error('여행당 초대 기록은 최대 50개입니다.');if(prior.some(g=>g.name===name))throw Error('같은 이름의 초대 기록이 있습니다. 활성 링크를 재사용하거나 다른 참여자라면 구분 이름을 지정하세요. 폐기된 주문은 보존됩니다.');await sync(t,share);const key=token(randomId()),participantId=token(randomId());
   await db.runTransaction(f,async tx=>{const [old,tr,reg,pub]=await Promise.all([tx.get(invite(key)),tx.get(doc('trips',t)),tx.get(doc('shareRegistry',share)),tx.get(doc('sharedTrips',share))]);if(old.exists()||!tr.exists()||tr.data().archived||tr.data().status==='여행완료'||!reg.exists()||reg.data().tripId!==t||reg.data().epoch!==(tr.data().shareEpoch??0)||!pub.exists()||pub.data().schema!==2||!pub.data().active)throw Error('여행 또는 공유 상태가 바뀌었습니다.');tx.set(invite(key),{tripId:t,shareToken:share,participantId,name,active:true,epoch:trip.shareEpoch??0});});return key;},
  async revoke(key){await master();await db.updateDoc(invite(key),{active:false});},
  async sync(t,share){await master();await sync(t,share);},
  async syncSchedule(t,s){await master();const invites=await tripInvites(t);const shares=[...new Set(invites.filter(g=>g.active).map(g=>g.shareToken))];for(const share of shares){try{await shareForTrip(t,share);}catch(e){if(e.message==='해당 여행의 활성 공유 링크가 필요합니다.')continue;throw e;}await publishMenu(t,share,s);}},
  async load(key){const g=await read(invite(key));if(!g||!g.active)throw Error('초대 링크가 만료되었거나 중지되었습니다.');return g;},
  async accept(key){const r=invite(key);await db.runTransaction(f,async tx=>{const snap=await tx.get(r);if(!snap.exists()||!snap.data().active)throw Error('초대 링크가 만료되었거나 중지되었습니다.');if(snap.data().acceptedAt!=null)return;tx.update(r,{acceptedAt:db.serverTimestamp()});});const g=await api.load(key);if(!g.acceptedAt)throw Error('초대 수락 서버 확인 필요');return g;},
  async catalog(key){const g=await api.load(key);return (await list(col('sharedTrips',token(g.shareToken),'guestMenus'))).sort((a,b)=>a.day-b.day||String(a.time).localeCompare(String(b.time)));},
  async readOrders(key,s){await api.load(key);return list(orders(key,s));},
  async save(key,s,i,q){await api.load(key);await db.setDoc(order(key,s,i),{qty:quantity(q)});},
  async masterOrders(t,s){await master();const guests=await tripInvites(t);return Promise.all(guests.map(async g=>({participantId:g.participantId,name:g.name,active:g.active,token:g.id,orders:await list(orders(g.id,s))})));},
  async masterSave(t,s,i,q,target){await master();const g=await read(invite(target.token));if(!g||!g.active||g.tripId!==t||guestOrderId(g.participantId)!==target.id)throw Error('이 여행의 활성 초대 참여자를 선택하세요.');await api.save(target.token,s,i,q);}
 };return api;
}
