import {fxMatchesAmount} from './expense-fx.mjs';
import {groupSettlement} from './group-settlement.mjs';
import {quantity} from './menu-store.mjs';
const fail=m=>{throw Error(m)};
const id=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,80}$/.test(x)?x:fail('ID 확인');
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e12?x:fail('금액 확인');
export const EXTRA_KINDS=['cost','costLink','classification','transfer','accountConfig','accountClosure','menuItem','check','record','legacyMap'];
// One canonical actual expense. References, menu price and estimates are not consumption.
export function expenseLink(expenseId,locator){
 const target=id(locator.kind==='domain'?'u_'+locator.id:locator.id);
 return {kind:'costLink',expenseId:id(expenseId),target,slot:locator.slot??'time'};
}
export function projectExtras(items){
 const entries=Object.entries(items), by=k=>entries.filter(([,v])=>v.kind===k).map(([id,v])=>({...v,id}));
 const legacy=by('expense'), maps=by('legacyMap'), mapped=new Map();
 for(const m of maps){if(m.id!=='z_'+m.sourceId||mapped.has(m.sourceId)||!legacy.some(e=>e.id===m.sourceId))fail('기존 경비 연결 확인');mapped.set(m.sourceId,m);}
 const costs=[...by('cost'),...legacy.filter(e=>mapped.has(e.id)).map(e=>{const m=mapped.get(e.id);return {id:e.id,kind:'cost',amount:e.amount,fx:null,payerId:m.payerId,date:m.date,title:m.title,approval:m.approval,voided:false,reason:'',sourceId:e.id};})], links=by('costLink'), classes=by('classification'), transfers=by('transfer'), config=by('accountConfig')[0], closure=by('accountClosure')[0];
 const pending=costs.filter(c=>!c.voided&&c.approval==='pending').map(c=>c.id);
 const total=costs.filter(c=>!c.voided&&c.approval==='confirmed').reduce((sum,c)=>money(sum+money(c.amount)),0);
 const legacyPrototype=legacy.filter(e=>!mapped.has(e.id)); let settlement=null;
 // No implicit merge or conversion of historical prototype or operating data.
 if(config){
  const labels=new Map(classes.map(c=>[c.expenseId,c]));
  if(labels.size!==classes.length)fail('경비 분류 중복');
  const unclassified=costs.filter(c=>!c.voided&&!labels.has(c.id)).map(c=>c.id);
  const ledger=costs.filter(c=>!c.voided&&labels.has(c.id)&&labels.get(c.id).category!=='exclude').map(c=>{
   const l=labels.get(c.id);return {id:c.id,amount:c.amount,kind:l.category,payerId:c.payerId,beneficiaryId:l.beneficiaryId,approval:c.approval,fx:c.fx};
  });
  settlement=groupSettlement({participants:config.participants,treasurerId:config.treasurerId,expenses:ledger,transfers:transfers.filter(x=>!x.voided).map(x=>({...x,kind:x.transferKind}))});
  settlement={...settlement,unclassified,canFinalize:settlement.canFinalize&&!unclassified.length&&!pending.length&&!legacyPrototype.length};
 }
 return {costs,links,classes,transfers,config,closure,total,pending,legacyPrototype,settlement,menus:by('menuItem'),checks:by('check'),records:by('record')};
}
export function createExtrasAdapter({db,f,session,readPlan,transact}){
 const path=(t,...p)=>db.doc(f,'planVNextTrips',id(t),...p);
 const col=(t,...p)=>db.collection(f,'planVNextTrips',id(t),...p);
 const list=async c=>(await db.getDocsFromServer(c)).docs.map(d=>({...d.data(),id:d.id}));
 const save=async(t,req)=>{
  const items=req.items;
  for(const [key,v] of Object.entries(items)){id(key);if(!EXTRA_KINDS.includes(v.kind))fail('추가 영역 자료 유형 확인');if(v.kind==='cost'){money(v.amount);if(v.fx!==null)fxMatchesAmount(v.fx,v.amount);} }
  return transact(t,{...req,mode:'write',original:'',items});
 };
 const read=async t=>{const p=await readPlan(t);return {...projectExtras(p.items),revision:p.revision,onlineOnly:true}};
 const memberWrite=async(t,req,key,value)=>{const u=await session();return transact(t,{...req,opId:id('m_'+id(u.memberId)+'_'+id(req.opId)),mode:'write',original:'',memberWrite:true,items:{[id(key)]:value}});};
 const get=async r=>{const s=await db.getDocFromServer(r);return s.exists()?s.data():null;};
 const personalPath=async(t,key)=>{const u=await session();return path(t,'personal',id(u.uid),'items',id(key))};
 return {
  readExtras:read,saveExtras:save,
  readSettlementRoster:async t=>{const u=await session();if(u.role!=='master')fail('정산 설정 권한');await readPlan(t);const r=await get(path(t,'finance','roster'));if(!r)return null;const trip=await get(db.doc(f,'trips',id(t)));const next=await session();if(next.uid!==u.uid||next.role!==u.role)fail('계정 변경');if(!trip||r.tripId!==t||r.groupId!==trip.groupId||!Number.isSafeInteger(r.revision)||r.revision<1||!Array.isArray(r.participants)||r.participants.length!==trip.people||!r.participants.length||r.participants.length>40||new Set(r.participants).size!==r.participants.length||!r.participants.every(x=>id(x))||typeof r.treasurerId!=='string'||r.treasurerId!==''&&!id(r.treasurerId))fail('검증된 참가자 확인');return {participants:r.participants,treasurerId:r.treasurerId,revision:r.revision};},
  saveMemberExpense:async(t,{expectedRevision,opId,expenseId,input})=>{const u=await session();const mid=id(u.memberId);if(input.fx!==null)fxMatchesAmount(input.fx,input.amount);return memberWrite(t,{expectedRevision,opId},id('x_'+mid+'_'+id(expenseId)),{kind:'cost',amount:money(input.amount),fx:input.fx,payerId:mid,authorId:mid,scheduleId:id(input.scheduleId),date:input.date,title:input.title,approval:'pending',voided:false,reason:''});},
  setAssignedCheck:async(t,{expectedRevision,opId,checkId,done})=>{const p=await readPlan(t),v=p.items[id(checkId)];if(p.revision!==expectedRevision||v?.kind!=='check')fail('준비물 확인');const {rev,op,...data}=v;return memberWrite(t,{expectedRevision,opId},checkId,{...data,done:done===true});},
  mapLegacyExpense:async(t,{expectedRevision,opId,sourceId,payerId,date,title,approval='confirmed'})=>save(t,{expectedRevision,opId,items:{['z_'+id(sourceId)]:{kind:'legacyMap',sourceId,payerId,date,title,approval}}}),
  // Private material never enters common items or common operation receipts.
  savePersonalExtra:async(t,key,data,expectedRevision=0)=>{const r=await personalPath(t,key);return db.runTransaction(f,async tx=>{const s=await tx.get(r);if((s.exists()?s.data().revision:0)!==expectedRevision)fail('개인 자료 최신 상태 확인');tx.set(r,{...data,revision:expectedRevision+1});});},
  // Explicit owner-requested single item copy. No whole-account export, no shared
  // receipt, no overwrite, no source deletion; server Rules check both scopes.
  copyOwnPersonalExtra:async({sourceTripId,targetTripId,itemId,expectedRevision,confirmation})=>{
   const source=id(sourceTripId),target=id(targetTripId),key=id(itemId),u=await session();
   if(source===target||confirmation!=='COPY_OWN_PERSONAL_ITEM'||!['master','member'].includes(u.role)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)fail('내 개인자료 복사 확인');
   const a=path(source,'personal',id(u.uid),'items',key),b=path(target,'personal',id(u.uid),'items',key);
   return db.runTransaction(f,async tx=>{
    const [src,dst,st,tt,cr]=await Promise.all([tx.get(a),tx.get(b),tx.get(db.doc(f,'trips',source)),tx.get(db.doc(f,'trips',target)),tx.get(path(target))]);
    const next=await session();
    if(next.uid!==u.uid||next.role!==u.role||next.memberId!==u.memberId||!src.exists()||dst.exists()||src.data().revision!==expectedRevision||!st.exists()||!tt.exists()||st.data().groupId!==tt.data().groupId||st.data().archived||tt.data().archived||tt.data().status==='여행완료'||!cr.exists()||cr.data().closed)fail('현재 소유권·원본 버전·대상 상태 확인');
    const data=src.data();tx.set(b,{...data,revision:1});return {copied:true,revision:1,sourcePreserved:true};
   });
  },
  readPersonalExtras:async t=>{const u=await session();return list(col(t,'personal',id(u.uid),'items'))},
  saveOrder:async(t,menuId,qty,target=null)=>{const u=await session(),mid=target?id(target):u.role==='master'?'master':id(u.memberId);if(target&&u.role!=='master')fail('대리 주문 권한');const r=path(t,'orders',id(menuId),'people',mid);await db.setDoc(r,{qty:quantity(qty)});},
  publishGuestMenu:async(t,token,menuId)=>{const m=(await read(t)).menus.find(x=>x.id===menuId);if(!m)fail('메뉴 확인');await db.setDoc(path(t,'guestMenus',id(token),'items',id(menuId)),{name:m.name,price:m.price,enabled:m.enabled});},
  readGuestMenu:async(t,token,menuId)=>get(path(t,'guestMenus',id(token),'items',id(menuId))),
  saveGuestOrder:async(t,token,menuId,qty)=>db.setDoc(path(t,'guestOrders',id(token),'items',id(menuId)),{qty:quantity(qty)}),
  readGuestOrder:async(t,token,menuId)=>get(path(t,'guestOrders',id(token),'items',id(menuId))),
  readOrders:async(t,menuId)=>list(col(t,'orders',id(menuId),'people')),
  orderEstimate:async(t,menuId,guestTokens=[])=>{const v=await read(t),m=v.menus.find(x=>x.id===menuId);if(!m)fail('메뉴 확인');const orders=await list(col(t,'orders',id(menuId),'people'));if(guestTokens.length&&(await session()).role!=='master')fail('초대자 통합 조회 권한');const guestOrders=await Promise.all([...new Set(guestTokens)].map(token=>get(path(t,'guestOrders',id(token),'items',id(menuId)))));return {menuId,orders,total:money([...orders,...guestOrders.filter(Boolean)].reduce((n,x)=>n+x.qty*m.price,0)),actualExpense:false};},
  // A trusted proof is mandatory; direct raw client request cannot manufacture one.
  closeExtras:async(t,{expectedRevision,opId})=>{const x=await read(t),proof=await get(path(t,'closureProofs',id(opId)));if(x.revision!==expectedRevision||!x.settlement?.canFinalize||x.closure?.closed||!proof?.ready||proof.sourceRevision!==expectedRevision)fail('신뢰 정산 확정 검증 필요');return save(t,{expectedRevision,opId,items:{a_close:{kind:'accountClosure',closed:true,sourceRevision:expectedRevision,snapshot:proof.snapshot,proofId:opId,reason:''}}});},
  reopenExtras:async(t,{expectedRevision,opId,reason})=>{const x=await read(t);if(!x.closure?.closed||!reason?.trim())fail('재개 사유 필요');return save(t,{expectedRevision,opId,items:{a_close:{kind:'accountClosure',closed:false,sourceRevision:expectedRevision,snapshot:x.closure.snapshot,proofId:x.closure.proofId,reason:reason.trim()}}});}
 };
}
