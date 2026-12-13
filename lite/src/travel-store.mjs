import {fxMatchesAmount,normalizeExpenseFx,reviseFx} from './expense-fx.mjs';
import {memberGroups} from './core.mjs';
import {watchTripCore} from './trip-watch.mjs';
// V26: authenticated, server-read trip repository. No fallback to local demo data.
// Session checks improve UX; Firestore Rules are the security boundary.
const id=x=>{if(typeof x!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(x))throw Error('잘못된 자료 ID');return x;};
const text=(v,max)=>{const s=String(v??'').trim();if(s.length>max)throw Error('입력 길이 초과');return s;};
const cash=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>1e12)throw Error('금액 확인');return n;};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw Error('날짜 확인');return v;};
export function tripData(input){
 const d={groupId:id(input.groupId),name:text(input.name,160),region:text(input.region,160),scope:input.scope,area:text(input.area,80),country:text(input.country,80),start:date(input.start),end:date(input.end),people:Number(input.people),status:input.status};
 if(!d.name||d.start>d.end||!Number.isInteger(d.people)||d.people<1||d.people>1000||!['domestic','overseas','kr'].includes(d.scope)||!['계획중','여행중','완료 대기중','완료대기중','여행완료'].includes(d.status))throw Error('여행 정보 확인');
 return d;
}
export const MAX_ALTERNATIVES=3;
export function alternativeData(input){
 const a={name:text(input.name,160),phone:text(input.phone,60),address:text(input.address,300),budget:cash(input.budget??0),memo:text(input.memo,2000),lat:input.lat==null||input.lat===''?null:Number(input.lat),lng:input.lng==null||input.lng===''?null:Number(input.lng)};
 if(!a.name||((a.lat===null)!==(a.lng===null))||(a.lat!==null&&(!Number.isFinite(a.lat)||!Number.isFinite(a.lng)||Math.abs(a.lat)>90||Math.abs(a.lng)>180)))throw Error('대안 장소 이름·좌표 확인');
 return a;
}
export function replacementData(old,index){
 if(old.archived===true||!Array.isArray(old.alternatives)||!Number.isInteger(index)||index<0||index>=old.alternatives.length)throw Error('선택한 대안 장소를 다시 확인하세요.');
 const chosen=alternativeData(old.alternatives[index]),prior=alternativeData({...old,name:old.place});
 const alternatives=old.alternatives.map((a,i)=>i===index?prior:alternativeData(a));
 const {durationMinutes,bufferMinutes,timeFixed,...previous}=old;return scheduleData({...previous,...chosen,place:chosen.name,done:false,manualKm:null,manualMins:null,expenseMemo:'',guideStage:'',alternatives});
}
export function scheduleData(input){
 const d={day:Number(input.day),time:text(input.time,12),place:text(input.place,160),category:text(input.category,80),budgetCategory:text(input.budgetCategory,80),budget:cash(input.budget),address:text(input.address,300),phone:text(input.phone,60),lat:input.lat==null||input.lat===''?null:Number(input.lat),lng:input.lng==null||input.lng===''?null:Number(input.lng),memo:text(input.memo,2000),expenseMemo:text(input.expenseMemo,2000),done:input.done===true};
 for(const [key,max,integer] of [['manualKm',40075,false],['manualMins',10080,true]]){if(Object.hasOwn(input,key)){const raw=input[key],v=raw===''||raw==null?null:Number(raw);if(v!==null&&(!Number.isFinite(v)||v<0||v>max||(integer&&!Number.isInteger(v))))throw Error('수동 이동 거리·시간 확인');d[key]=v;}}
 for(const key of ['durationMinutes','bufferMinutes'])if(Object.hasOwn(input,key)){const raw=input[key];const v=raw===null||raw===''?null:typeof raw==='boolean'?NaN:Number(raw);if(v!==null&&(!Number.isInteger(v)||v<0||v>1440))throw Error('체류·여유시간 확인');d[key]=v;}
 if(Object.hasOwn(input,'timeFixed')){if(typeof input.timeFixed!=='boolean'||input.timeFixed&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))throw Error('고정 시각 확인');d.timeFixed=input.timeFixed;}
 if(Object.hasOwn(input,'guideStage')){if(!["","preOverseas","leaveOverseas","krDeparture","foreignArrival","overseasStay","foreignDeparture","krArrival","airportUnknown","preDomestic","leaveDomestic","road","checkin","checkout","domesticStay","returnHome"].includes(input.guideStage))throw Error('여행 상황 확인');d.guideStage=input.guideStage;}
 if(Object.hasOwn(input,'alternatives')){if(!Array.isArray(input.alternatives)||input.alternatives.length>MAX_ALTERNATIVES)throw Error('대안 장소는 최대 3개입니다.');d.alternatives=input.alternatives.map(alternativeData);}
 if(!d.place||!Number.isInteger(d.day)||d.day<1||d.day>366||((d.lat===null)!==(d.lng===null))||(d.lat!==null&&(!Number.isFinite(d.lat)||!Number.isFinite(d.lng)||Math.abs(d.lat)>90||Math.abs(d.lng)>180)))throw Error('일정 정보 확인');
 return d;
}
export function expenseData(input,authorMemberId){
 const d={stage:text(input.stage,40),cat:text(input.cat,80),place:text(input.place,160),amount:cash(input.amount),scheduleId:input.scheduleId?id(input.scheduleId):'',memo:text(input.memo,2000),authorMemberId:id(authorMemberId)};
 if(Object.hasOwn(input,'spentDate'))d.spentDate=input.spentDate===''?'':date(input.spentDate);
 if(Object.hasOwn(input,'spentTime')){const v=String(input.spentTime??'');if(v&&!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v))throw Error('지출 시간 확인');d.spentTime=v;}
 for(const [k,max] of [['address',300],['phone',60],['payer',80]])if(Object.hasOwn(input,k))d[k]=text(input[k],max);
 if(Object.hasOwn(input,'lat')||Object.hasOwn(input,'lng')){const coord=v=>v==null||v===''?null:Number(v);d.lat=coord(input.lat);d.lng=coord(input.lng);if((d.lat===null)!==(d.lng===null)||d.lat!==null&&(!Number.isFinite(d.lat)||!Number.isFinite(d.lng)||Math.abs(d.lat)>90||Math.abs(d.lng)>180))throw Error('지출 장소 좌표 확인');}
 if(!d.place)throw Error('지출 장소 확인');
 if(Object.hasOwn(input,'fx'))d.fx=fxMatchesAmount(input.fx,d.amount);
 return d;
}
// Exact canonical fields, not just amount/place. Never silently overwrite an existing operation ID.
const sameExpense=(actual,expected)=>actual?.archived!==true&&Object.keys(actual??{}).filter(k=>k!=='archived').length===Object.keys(expected).length&&Object.keys(expected).every(k=>Object.hasOwn(actual,k)&&(k==='fx'?sameFx(actual[k],expected[k]):Object.is(actual[k],expected[k])));
const sameFx=(a,b)=>{try{return JSON.stringify(normalizeExpenseFx(a))===JSON.stringify(normalizeExpenseFx(b));}catch{return false;}};
const syncError=(message,code)=>Object.assign(Error(message),{code});
export function createTravelStore({db,f,session,randomId}){
 const doc=(...p)=>db.doc(f,...p), col=(...p)=>db.collection(f,...p);
 const read=async r=>{const x=await db.getDocFromServer(r);return x.exists()?{...x.data(),id:x.id}:null;};
 const list=async q=>(await db.getDocsFromServer(q)).docs.map(x=>({...x.data(),id:x.id}));
 const master=async()=>{const u=await session();if(u.role!=='master')throw Error('마스터만 관리 가능');return u;};
 const parent=async t=>{await session();const v=await read(doc('trips',id(t)));if(!v)throw Error('여행 없음');return v;};
 const create=async(r,d)=>db.runTransaction(f,async tx=>{if((await tx.get(r)).exists())throw Error('중복 ID');tx.set(r,d);});
 const editable=async(tx,r)=>{const s=await tx.get(r);if(!s.exists()||s.data().archived===true||s.data().status==='여행완료')throw Error('수정 가능한 여행이 아닙니다.');return s.data();};
 const bump=(tx,r,v)=>{if(Object.hasOwn(v,'scheduleRevision')){if(!Number.isSafeInteger(v.scheduleRevision)||v.scheduleRevision<0||v.scheduleRevision>=Number.MAX_SAFE_INTEGER-1)throw Error('일정 변경번호 확인');tx.update(r,{scheduleRevision:v.scheduleRevision+1});}};
 const scheduleMutation=async(t,fn)=>{const r=doc('trips',id(t));return db.runTransaction(f,async tx=>{const v=await editable(tx,r);const result=await fn(tx,v);bump(tx,r,v);return result;});};
 return {
  // Isolated opt-in activation; no UI calls this yet.
  async activateScheduleGuard(t){await master();const r=doc('trips',id(t));return db.runTransaction(f,async tx=>{const v=await editable(tx,r);if(Object.hasOwn(v,'scheduleRevision'))return v.scheduleRevision;tx.update(r,{scheduleRevision:0});return 0;});},
  watchCore(t,baseline,onChange,onError){return watchTripCore({db,f,t:id(t),baseline,onChange,onError});},
  async setCompleted(t,complete){await master();const r=doc('trips',id(t));await db.runTransaction(f,async tx=>{const s=await tx.get(r);if(!s.exists()||s.data().archived===true)throw Error('활성 여행 없음');const old=s.data().status;if(complete){if(old==='여행완료')return;tx.update(r,{status:'여행완료'});}else{if(old!=='여행완료')throw Error('완료된 여행만 재개방할 수 있습니다.');tx.update(r,{status:'완료 대기중'});}});},
  async archiveTrip(t,archived){await master();const r=doc('trips',id(t));await db.runTransaction(f,async tx=>{const s=await tx.get(r);if(!s.exists())throw Error('여행 없음');const v=s.data(),next=archived===true;if((v.archived===true)===next)return;tx.update(r,{archived:next,shareEpoch:(v.shareEpoch??0)+(next?1:0)});});},
  async archiveRecord(t,k,kind,archived){await master();if(!['schedules','expenses'].includes(kind))throw Error('자료 유형 확인');if(kind==='schedules'){const r=doc('trips',id(t),kind,id(k));await scheduleMutation(t,async tx=>{const s=await tx.get(r);if(!s.exists())throw Error('일정 없음');tx.update(r,{archived:archived===true});});return;}const trip=await parent(t);if(trip.archived===true)throw Error('여행을 먼저 복구하세요.');await db.updateDoc(doc('trips',id(t),kind,id(k)),{archived:archived===true});},
  async listTrips(){const u=await session(),c=col('trips');if(u.role==='master')return list(c);const rows=await Promise.all(memberGroups(u).map(g=>list(db.query(c,db.where('groupId','==',id(g))))));return [...new Map(rows.flat().map(t=>[t.id,t])).values()];},
  async getTripAccess(t){return parent(t);},
  async getOfflineTrip(t){const trip=await parent(t);return {trip,schedules:await list(col('trips',t,'schedules'))};},
  async getTrip(t){const trip=await parent(t);const [schedules,expenses]=await Promise.all([list(col('trips',t,'schedules')),list(col('trips',t,'expenses'))]);return {trip,schedules,expenses};},
  async createTrip(input){await master();const t=randomId();await create(doc('trips',t),tripData(input));return t;},
  async updateTrip(t,input){await master();const old=await parent(t),d=tripData(input);if(old.groupId!==d.groupId)throw Error('그룹 이동은 별도 절차 필요');await db.updateDoc(doc('trips',t),d);},
  async setScheduleDone(t,s,done){await master();const r=doc('trips',id(t),'schedules',id(s));await scheduleMutation(t,async tx=>{const old=await tx.get(r);if(!old.exists()||old.data().archived===true)throw Error('활성 일정 없음');tx.update(r,{done:done===true});});},
  async replaceWithAlternative(t,s,index,expected){await master();const old=doc('trips',id(t),'schedules',id(s)),nextId=randomId(),next=doc('trips',t,'schedules',nextId);await scheduleMutation(t,async tx=>{const [a,b]=await Promise.all([tx.get(old),tx.get(next)]);if(!a.exists()||b.exists())throw Error('일정 상태 또는 신규 ID 확인');const source=a.data();if(!source.alternatives?.[index]||JSON.stringify(alternativeData(source.alternatives[index]))!==JSON.stringify(alternativeData(expected)))throw Error('대안 장소가 변경되었습니다. 다시 조회하세요.');const data=replacementData(source,index);tx.set(next,data);tx.update(old,{archived:true});});return nextId;},
  async saveSchedule(t,input,s=null){await master();const d=scheduleData(input),key=s?id(s):id(randomId()),r=doc('trips',id(t),'schedules',key);await scheduleMutation(t,async tx=>{const old=await tx.get(r);if(s){if(!old.exists()||old.data().archived===true)throw Error('활성 일정 없음');tx.update(r,d);}else{if(old.exists())throw Error('중복 ID');tx.set(r,d);}});return key;},
  // Stable-ID create for the offline outbox; existing online saveExpense is unchanged.
  async syncNewExpense(t,input,operationId,expectedUid,{verifyOnly=false,active=()=>true}={}){
   const u=await session();
   if(!expectedUid||u.uid!==expectedUid||!['master','member'].includes(u.role))throw syncError('현재 로그인 사용자가 다릅니다.','permission-denied');
   const tripRef=doc('trips',id(t)),r=doc('trips',t,'expenses',id(operationId));
   const author=u.role==='master'?'master':u.memberId,d=expenseData(input,author);
   if(verifyOnly){
    // Server reads only; a missing document does not prove a prior request will never commit.
    const trip=await db.getDocFromServer(tripRef);
    if(!trip.exists()||trip.data().archived===true)throw syncError('여행 권한 확인 필요','permission-denied');
    const old=await db.getDocFromServer(r);
    if(!old.exists())return {status:'missing',recordId:r.id};
    if(!sameExpense(old.data(),d))throw syncError('기존 작업 ID의 서버 자료가 다릅니다.','conflict');
    return {status:'confirmed',recordId:r.id};
   }
   if(!active())throw syncError('현재 이용 범위가 변경되었습니다.','unavailable');
   await db.runTransaction(f,async tx=>{
    if(!active())throw syncError('현재 이용 범위가 변경되었습니다.','unavailable');
    const trip=await tx.get(tripRef),old=await tx.get(r);
    if(!trip.exists()||trip.data().archived===true)throw syncError('여행 권한 확인 필요','permission-denied');
    if(old.exists()){
     if(!sameExpense(old.data(),d))throw syncError('기존 작업 ID의 서버 자료가 다릅니다.','conflict');
     return; // previous commit already present; never overwrite or create another ID
    }
    // The same transaction observes the closure before any write; Rules also guard legacy expense writes.
    // Existing identical receipts above remain confirmable even during a freeze.
    const closure=await tx.get(doc('trips',t,'accounting','closure'));
    if(closure.exists())throw syncError('정산 확인 또는 확정 중입니다. 기기에 보관하고 재개방 후 전송하세요.','settlement-hold');
    if(trip.data().status==='여행완료')throw syncError('완료된 여행은 수정할 수 없습니다.','failed-precondition');
    if(u.role!=='master'&&!d.scheduleId)throw syncError('본인 연결 일정 지출만 입력 가능','permission-denied');
    if(d.scheduleId){
     const s=await tx.get(doc('trips',t,'schedules',d.scheduleId));
     if(!s.exists()||s.data().archived===true)throw syncError('연결 일정이 변경되었습니다.','conflict');
     if(u.role!=='master'&&(s.data().budget<1||s.data().budgetCategory!==d.cat))throw syncError('연결 일정의 예산 또는 분류가 변경되었습니다.','conflict');
    }
    if(!active())throw syncError('현재 이용 범위가 변경되었습니다.','unavailable');
    tx.set(r,d);
   });
   // Transaction resolved; explicit server read verifies the same record, not a cached copy.
   let saved;try{saved=await db.getDocFromServer(r);}catch{throw syncError('서버 저장 결과를 확인할 수 없습니다.','unavailable');}
   if(!saved.exists())throw syncError('서버 저장 결과를 확인할 수 없습니다.','unavailable');
   if(!sameExpense(saved.data(),d))throw syncError('서버 자료가 변경되었습니다.','conflict');
   return {status:'confirmed',recordId:r.id};
  },
  async saveExpense(t,input,e=null){const u=await session();await parent(t);const r=doc('trips',t,'expenses',e?id(e):randomId());await db.runTransaction(f,async tx=>{
   const old=e?(await tx.get(r)):null;if(e&&!old.exists())throw Error('지출 없음');
   const author=e?old.data().authorMemberId:(u.role==='master'?'master':u.memberId);const prior=e?old.data().fx:null;const candidate=Object.hasOwn(input,'fx')?input.fx:prior;const d=expenseData(candidate?{...input,fx:candidate}:input,author);if(prior&&!sameFx(d.fx,reviseFx(prior,d.fx.payment)))throw Error('외화 변경 이력이 달라졌습니다. 다시 조회하세요.');if(!prior&&d.fx&&d.fx.history.length)throw Error('신규 외화 기록에는 변경 이력이 없어야 합니다.');
   if(u.role!=='master'){
    if(author!==u.memberId||!d.scheduleId||(e&&old.data().scheduleId!==d.scheduleId))throw Error('본인 연결 일정 지출만 입력 가능');
    const s=await tx.get(doc('trips',t,'schedules',d.scheduleId));if(!s.exists()||s.data().budget<1||s.data().budgetCategory!==d.cat)throw Error('예산 1원 이상 기존 연결 일정의 분류만 허용');
   }else if(d.scheduleId&&!(await tx.get(doc('trips',t,'schedules',d.scheduleId))).exists())throw Error('연결 일정 없음');
   if(e)tx.update(r,d);else tx.set(r,d);
  });return r.id;}
 };
}
