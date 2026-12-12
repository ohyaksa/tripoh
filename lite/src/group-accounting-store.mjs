import {accountingPolicy} from './group-accounting-policy.mjs';
import {memberGroups} from './core.mjs';
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
const fail=m=>{throw Error(m);};
const money=v=>{if(!Number.isSafeInteger(v)||v<0||v>1e12)fail('금액 확인');return v;};
const text=(v,max)=>{const s=String(v??'').trim();if(s.length>max)fail('입력 길이 확인');return s;};
export function configData(input,{trip,roster,masterParticipates=false}){
 const policy=accountingPolicy(input.policy),ids=input.participantIds,treasurerId=input.treasurerId??'';
 if(!policy.shared||!Array.isArray(ids)||ids.length<1||ids.length>1000||ids.length!==trip.people||ids.some(x=>!id(x))||new Set(ids).size!==ids.length)fail('실제 참가자와 여행 인원을 확인하세요.');
 const map=new Map();
 for(const m of roster.filter(m=>m.active===true&&memberGroups(m).includes(trip.groupId))){if(!id(m.memberId)||map.has(m.memberId)||m.memberId==='master')fail('회원 식별 정보 확인');map.set(m.memberId,text(m.name,80));}
 if(masterParticipates)map.set('master','마스터');
 if(ids.some(x=>!map.get(x)))fail('이 여행의 활성 회원만 선택하세요. 초대 참가자 지원은 준비 중입니다.');
 if(policy.fund&&(!id(treasurerId)||(treasurerId!=='master'&&!ids.includes(treasurerId))))fail('총무를 지정하세요.');
 if(!policy.fund&&treasurerId!==''&&treasurerId!=='master'&&!ids.includes(treasurerId))fail('정산 담당자 확인');
 return {schema:1,policy,participantIds:ids.slice().sort(),labels:Object.fromEntries(ids.slice().sort().map(k=>[k,map.get(k)])),treasurerId,locked:false};
}
export function privateExpenseData(input){
 const date=String(input.date??'');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)fail('날짜 확인');
 const place=text(input.place,160);if(!place)fail('사용처를 입력하세요.');
 return {date,place,amount:money(input.amount),memo:text(input.memo,1000),archived:input.archived===true};
}
// Separate paths by read authority. No private data flows to group ledger or exports.
export function createGroupAccountingStore({db,f,session,randomId}){
 const doc=(...p)=>db.doc(f,...p),col=(...p)=>db.collection(f,...p);
 const tripRef=t=>{if(!id(t))fail('여행 확인');return doc('trips',t);};
 const conf=t=>doc('trips',t,'accounting','settings');
 async function own(t){tripRef(t);const u=await session();if(!['master','member'].includes(u.role))fail('로그인 확인');const m=u.role==='master'?'master':u.memberId;if(!id(m))fail('회원 확인');return m;}
 return {
  async loadConfig(t){await session();tripRef(t);const s=await db.getDocFromServer(conf(t));return s.exists()?s.data():null;},
  async saveDraft(t,input){const u=await session();if(u.role!=='master')fail('여행 관리자만 설정할 수 있습니다.');const tr=await db.getDocFromServer(tripRef(t));if(!tr.exists())fail('여행 확인');const trip=tr.data();const [g,rs]=await Promise.all([db.getDocFromServer(doc('groups',trip.groupId)),db.getDocsFromServer(col('members'))]);const next=configData(input,{trip,roster:rs.docs.map(x=>x.data()),masterParticipates:g.data()?.masterParticipates===true});
   await db.runTransaction(f,async tx=>{const [a,b]=await Promise.all([tx.get(tripRef(t)),tx.get(conf(t))]);if(!a.exists()||a.data().groupId!==trip.groupId||a.data().people!==trip.people||a.data().archived===true||a.data().status==='여행완료')fail('여행 정보가 변경되었습니다.');if(b.exists()&&b.data().locked)fail('이미 시작한 정산 설정은 변경할 수 없습니다.');tx.set(conf(t),next);});return next;},
  async listPrivate(t){const m=await own(t);return (await db.getDocsFromServer(col('trips',t,'privateExpenses',m,'items'))).docs.map(x=>({...x.data(),id:x.id}));},
  async savePrivate(t,input,recordId=null){const m=await own(t),k=recordId??randomId();if(!id(k))fail('기록 확인');const v=privateExpenseData(input),r=doc('trips',t,'privateExpenses',m,'items',k);await db.runTransaction(f,async tx=>{const old=await tx.get(r);if(old.exists()!==!!recordId)fail('기록 상태가 변경되었습니다.');tx.set(r,v);});return k;}
 };
}
