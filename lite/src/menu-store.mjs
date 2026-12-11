import {inMemberGroup} from './core.mjs';
// V28: menu price is immutable. Disable old item and create replacement rather than rewrite order history.
const id=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(x))throw Error('ID 확인');return x;};
export function menuItem(input){const name=String(input.name??'').trim(),price=Number(input.price);if(!name||name.length>100||!Number.isSafeInteger(price)||price<0||price>1e12)throw Error('메뉴 이름·가격 확인');return {name,price,enabled:true};}
export function quantity(x){const q=Number(x);if(x===''||x===null||!Number.isInteger(q)||q<0||q>99)throw Error('수량 0~99 입력');return q;}
export function orderTotals(items){const people=new Map();let total=0,qty=0;const rows=items.map(i=>{let count=0;for(const o of i.orders){const q=quantity(o.qty),amount=q*i.price;count+=q;total+=amount;qty+=q;const p=people.get(o.id)??{id:o.id,name:o.name,qty:0,amount:0};p.qty+=q;p.amount+=amount;people.set(o.id,p);}return {...i,count,amount:count*i.price};});return {rows,people:[...people.values()],total,qty};}
export function createMenuStore({db,f,session,randomId,guests=null}){
 const doc=(...p)=>db.doc(f,...p),col=(...p)=>db.collection(f,...p),p=(t,s,...a)=>['trips',id(t),'menus',id(s),...a];
 const list=async(...a)=>(await db.getDocsFromServer(col(...a))).docs.map(x=>({...x.data(),id:x.id}));
 const master=async()=>{if((await session()).role!=='master')throw Error('마스터만 메뉴 관리 가능');};
 async function syncGuestMenu(t,s){if(!guests)return;try{await guests.syncSchedule(t,s);}catch(e){throw Error('메뉴 원본은 저장되었습니다. 공유 메뉴 갱신 실패: 공유 화면에서 메뉴를 다시 갱신하세요.');}}
 return {
  async load(t,s){const u=await session();const m=await db.getDocFromServer(doc(...p(t,s)));if(!m.exists())return null;const items=await list(...p(t,s,'items'));const rows=await Promise.all(items.map(async i=>({...i,orders:[...await list(...p(t,s,'items',i.id,'orders')),...(u.role==='master'?(await list(...p(t,s,'items',i.id,'guestOrders'))).map(o=>({...o,id:'history:'+o.id,name:o.name+' (복구 이력)'})):[])]})));const invited=u.role==='master'&&guests?await guests.masterOrders(t,s):[];return {open:m.data().open,items:guests?guests.combine(rows,invited):rows,guests:invited.filter(g=>g.active).map(g=>({id:'guest:'+g.participantId,name:g.name,token:g.token,guest:true})),includesGuests:u.role==='master'};},
  async setOpen(t,s,open){await master();await db.setDoc(doc(...p(t,s)),{open:open===true});await syncGuestMenu(t,s);},
  async addItem(t,s,v){await master();await db.setDoc(doc(...p(t,s,'items',randomId())),menuItem(v));await syncGuestMenu(t,s);},
  async disableItem(t,s,i){await master();await db.updateDoc(doc(...p(t,s,'items',id(i))),{enabled:false});await syncGuestMenu(t,s);},
  async saveOrder(t,s,i,q,target=null){const u=await session();let mid=u.role==='master'?'master':id(u.memberId),name=u.role==='master'?'마스터':u.name;
   if(target?.guest){if(u.role!=='master'||!guests)throw Error('마스터만 초대자 주문 입력 가능');return guests.masterSave(t,s,i,q,target);}
   if(target){if(u.role!=='master')throw Error('다른 회원의 주문은 마스터만 입력할 수 있습니다.');if(!/^[a-f0-9]{48}$/.test(target.id??'')||typeof target.email!=='string'||target.email!==target.email.toLowerCase()||!target.email.includes('@')||target.email.includes('/')||target.email.length>254)throw Error('주문자 확인');
    const [trip,person]=await Promise.all([db.getDocFromServer(doc('trips',id(t))),db.getDocFromServer(doc('members',target.email))]);const member=person.exists()?person.data():null;
    if(!trip.exists()||!member||member.active!==true||member.memberId!==target.id||!inMemberGroup(member,trip.data().groupId))throw Error('현재 여행 그룹의 활성 회원만 주문할 수 있습니다.');mid=member.memberId;name=member.name;}
   if(mid==='master'){const tr=await db.getDocFromServer(doc('trips',id(t)));if(!tr.exists())throw Error('여행 없음');const g=await db.getDocFromServer(doc('groups',tr.data().groupId));if(g.data()?.masterParticipates!==true)throw Error('마스터가 이 그룹에 참여해야 본인 주문을 등록할 수 있습니다.');}
   await db.setDoc(doc(...p(t,s,'items',id(i),'orders',mid)),{qty:quantity(q),name});}
 };
}
