import {inMemberGroup} from './core.mjs';
import {expenseData} from './travel-store.mjs';
// V27 trip-scoped supplementary features. Every request uses current server session.
const safeId=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(x))throw Error('자료 ID 확인');return x;};
const text=(x,max,required=false)=>{const v=String(x??'').trim();if(v.length>max||(required&&!v))throw Error('입력값 확인');return v;};
export function carData(input){
 const capacity=Number(input.capacity),driver=text(input.driver,80),name=text(input.name,80,true);
 const riders=Array.isArray(input.riders)?input.riders.map(x=>text(x,80,true)):String(input.riders??'').split(',').map(x=>x.trim()).filter(Boolean).map(x=>text(x,80,true));
 if(!Number.isInteger(capacity)||capacity<1||capacity>20||riders.length>capacity-1||new Set(riders).size!==riders.length||(driver&&riders.includes(driver)))throw Error('차량 인승·중복 탑승자를 확인하세요.');
 return {name,capacity,driver,riders};
}
// Stable IDs are authoritative; names are display snapshots, including duplicate names.
export function memberCarData(input,roster){
 const capacity=Number(input.capacity),name=text(input.name,80,true),driverId=String(input.driverId??''),riderIds=input.riderIds??[];
 const byId=new Map(roster.filter(m=>m.active!==false).map(m=>[m.memberId,m.name]));
 const allowed=id=>id==='master'||(/^[a-f0-9]{48}$/.test(id)&&byId.has(id));
 if(!Array.isArray(riderIds)||!Number.isInteger(capacity)||capacity<1||capacity>20||riderIds.length>capacity-1||new Set(riderIds).size!==riderIds.length||(driverId&&!allowed(driverId))||riderIds.some(id=>!allowed(id)||id===driverId))throw Error('차량 인승·회원 배정을 확인하세요.');
 const label=id=>id==='master'?'마스터':text(byId.get(id),80,true);
 return {name,capacity,driver:driverId?label(driverId):'',riders:riderIds.map(label),driverId,riderIds:[...riderIds]};
}
export const CHECK_GROUPS=Object.freeze([['prep','여행 준비물'],['food','사전 먹거리'],['buy','현장 구입품목'],['etc','예약·확인 사항']]);
export const CHECK_DEFAULTS=Object.freeze([
 {major:'prep',category:'공통 필수품',title:'아이스박스 및 보냉팩',memo:'장보기 고기·음료 보관용',price:0},
 {major:'prep',category:'공통 필수품',title:'멀티탭 및 휴대폰 충전기',memo:'숙소 공용 사용',price:0},
 {major:'prep',category:'상비약·구급함',title:'소화제·진통제·밴드·멀미약',memo:'비상 상비약 챙기기',price:0},
 {major:'food',category:'주식·김치·반찬',title:'집김치 및 기본 반찬',memo:'바비큐 곁들임용',price:0},
 {major:'buy',category:'현지 마트 장보기',title:'바비큐용 삼겹살·목살',memo:'인원수 맞춰 구매 · 금액 직접 확인',price:0},
 {major:'etc',category:'식당·매표 사전예약',title:'주요 식당 단체석 사전 전화 예약',memo:'방문 전 예약 확인',price:0}
]);
const money=v=>{const n=Number(v);if(v===''||v==null||!Number.isSafeInteger(n)||n<0||n>1e12)throw Error('구입 금액 확인');return n;};
export function checkData(input,assignee=input.assignee??''){const d={title:text(input.title,120,true),category:text(input.category,80),assignee:assignee?safeId(assignee):'',done:input.done===true};if(Object.hasOwn(input,'major')){if(!['',...CHECK_GROUPS.map(x=>x[0])].includes(input.major))throw Error('준비물 분류 확인');d.major=input.major;}if(Object.hasOwn(input,'price'))d.price=money(input.price);if(Object.hasOwn(input,'memo'))d.memo=text(input.memo,300);if(Object.hasOwn(input,'ledgerExpenseId'))d.ledgerExpenseId=input.ledgerExpenseId?safeId(input.ledgerExpenseId):'';return d;}
export function uncheckedText(rows,labelFor=()=> '미지정'){return rows.filter(x=>!x.done).map(x=>'• ['+(x.category||'기타')+'] '+x.title+' (담당: '+labelFor(x.assignee)+')'+(x.price?' · '+x.price.toLocaleString('ko-KR')+'원':'')).join('\n');}
export function purchaseExpense(check,input){if(check.major!=='buy'||check.ledgerExpenseId)throw Error('현장 구입품목 또는 기존 반영 상태 확인');const d={stage:'여행중',cat:'장보기',place:text(input.place,160,true),amount:money(input.amount),scheduleId:'',memo:text('[구입] '+check.title+(check.memo?' · '+check.memo:''),2000)};for(const k of ['spentDate','spentTime'])if(Object.hasOwn(input,k))d[k]=input[k];return expenseData(d,'master');}
export function createTripExtras({db,f,session,randomId}){
 const col=(...p)=>db.collection(f,...p),doc=(...p)=>db.doc(f,...p),list=async(...p)=>(await db.getDocsFromServer(col(...p))).docs.map(x=>({...x.data(),id:x.id}));
 const path=(t,...p)=>['trips',safeId(t),...p];
 const own=async()=>{const u=await session();return {...u,identity:u.role==='master'?'master':safeId(u.memberId)};};
 const master=async()=>{const u=await own();if(u.role!=='master')throw Error('마스터만 관리 가능');return u;};
 const parent=async t=>{const x=await db.getDocFromServer(doc(...path(t)));if(!x.exists())throw Error('여행 없음');return x.data();};
 return {
  async loadOfflineNotices(t){await own();await parent(t);return {notices:await list(...path(t,'notices'))};},
  async load(t){const u=await own();await parent(t);const [notices,checks,personal,cars]=await Promise.all([list(...path(t,'notices')),list(...path(t,'checklists')),list(...path(t,'personalChecks',u.identity,'items')),list(...path(t,'cars'))]);return {notices,checks,personal,cars};},
  async saveNotice(t,input,slot=null){await master();await parent(t);const d={title:text(input.title,30,true),body:text(input.body,300),date:text(input.date,10,true)};if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date))throw Error('날짜 확인');return db.runTransaction(f,async tx=>{
    if(slot){if(!['1','2','3','4','5'].includes(slot))throw Error('공지 슬롯 확인');const r=doc(...path(t,'notices',slot));if(!(await tx.get(r)).exists())throw Error('공지 없음');tx.set(r,d);return slot;}
    const refs=['1','2','3','4','5'].map(x=>doc(...path(t,'notices',x)));const rows=await Promise.all(refs.map(r=>tx.get(r)));const i=rows.findIndex(x=>!x.exists());if(i<0)throw Error('공지 최대 5개입니다.');tx.set(refs[i],d);return refs[i].id;
   });},
  async removeNotice(t,k){await master();await db.deleteDoc(doc(...path(t,'notices',safeId(k))));},
  async addDefaultChecks(t){await master();await parent(t);const existing=await list(...path(t,'checklists'));const keys=new Set(existing.map(x=>x.title.trim()));const candidates=CHECK_DEFAULTS.map((x,i)=>({...x,id:'v42-default-'+(i+1)})).filter(x=>!keys.has(x.title));return db.runTransaction(f,async tx=>{const refs=candidates.map(x=>doc(...path(t,'checklists',x.id)));const reads=await Promise.all(refs.map(r=>tx.get(r)));let count=0;for(let i=0;i<refs.length;i++)if(!reads[i].exists()){tx.set(refs[i],checkData(candidates[i],''));count++;}return count;});},
  async postPurchase(t,k,input){await master();await parent(t);const check=doc(...path(t,'checklists',safeId(k))),expenseId=randomId(),expense=doc(...path(t,'expenses',expenseId));return db.runTransaction(f,async tx=>{const row=await tx.get(check),target=await tx.get(expense);if(!row.exists())throw Error('구입품목 없음');const data=row.data();if(data.ledgerExpenseId)return data.ledgerExpenseId;if(target.exists())throw Error('지출 ID 중복');const d=purchaseExpense(data,input),tr=(await tx.get(doc('trips',t))).data();if(tr.route)Object.assign(d,{routeRevision:tr.route.revision,recordRevision:1});tx.set(expense,d);tx.update(check,{done:true,ledgerExpenseId:expenseId});return expenseId;});},
  async saveCheck(t,input,k=null,personal=false){const u=personal?await own():await master();const trip=await parent(t);if(!personal&&input.assignee==='master'){const group=await db.getDocFromServer(doc('groups',trip.groupId));if(group.data()?.masterParticipates!==true){const old=k?await db.getDocFromServer(doc(...path(t,'checklists',safeId(k)))):null;if(!old?.exists()||old.data().assignee!=='master')throw Error('마스터 미참여 그룹에는 새 준비물 담당자로 지정할 수 없습니다.');}}const p=personal?path(t,'personalChecks',u.identity,'items'):path(t,'checklists');const {ledgerExpenseId,...editable}=input;const d=checkData(editable,personal?u.identity:input.assignee);const r=doc(...p,k?safeId(k):randomId());if(k)await db.updateDoc(r,d);else await db.setDoc(r,d);return r.id;},
  async markCheck(t,k,done,personal=false){const u=await own();await parent(t);const p=personal?path(t,'personalChecks',u.identity,'items'):path(t,'checklists');await db.updateDoc(doc(...p,safeId(k)),{done:done===true});},
  async removeCheck(t,k,personal=false){const u=personal?await own():await master();const p=personal?path(t,'personalChecks',u.identity,'items'):path(t,'checklists');const r=doc(...p,safeId(k));if(!personal){await db.runTransaction(f,async tx=>{const row=await tx.get(r);if(row.exists()&&row.data().ledgerExpenseId)throw Error('가계부 반영된 항목은 삭제할 수 없습니다. 지출 기록은 가계부에서 관리하세요.');if(row.exists())tx.delete(r);});}else await db.deleteDoc(r);},
  async saveCar(t,input,k=null){await master();const trip=await parent(t);if(trip.archived)throw Error('여행을 먼저 복구하세요.');const roster=(await db.getDocsFromServer(col('members'))).docs.map(d=>d.data()).filter(m=>inMemberGroup(m,trip.groupId));const group=await db.getDocFromServer(doc('groups',trip.groupId));if(group.data()?.masterParticipates!==true&&(input.driverId==='master'||input.riderIds?.includes('master'))){const old=k?await db.getDocFromServer(doc(...path(t,'cars',safeId(k)))):null;const prev=old?.exists()?old.data():{};if((input.driverId==='master'&&prev.driverId!=='master')||(input.riderIds?.includes('master')&&!prev.riderIds?.includes('master')))throw Error('마스터 미참여 그룹에는 마스터를 새로 배정할 수 없습니다.');}const value=memberCarData(input,roster);const r=doc(...path(t,'cars',k?safeId(k):randomId()));if(k)await db.updateDoc(r,value);else await db.setDoc(r,value);return r.id;},
  async removeCar(t,k){await master();await db.deleteDoc(doc(...path(t,'cars',safeId(k))));}
 };
}
