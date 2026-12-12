import {finalizationSnapshot} from './group-finalization.mjs';
import {accountingPolicy} from './group-accounting-policy.mjs';
import {sharedExpenseData,transferData,voidData} from './group-accounting-store.mjs';
import {projectGroupLedger} from './group-ledger-source.mjs';
import {fxMatchesAmount} from './expense-fx.mjs';
export const GROUP_ARCHIVE_COLLECTIONS=Object.freeze(['accountingExpenses','accountingTransfers','accountingClassifications','accountingExpenseVoids','accountingTransferVoids']);
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,k)=>plain(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canonical=v=>JSON.stringify(sort(v));
const sort=v=>Array.isArray(v)?v.map(sort):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;
const check=(v,m)=>{if(!v)throw Error(m);};
const exact=(a,b,m)=>check(canonical(a)===canonical(b),m);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function isGroupArchivePath(p){return p.length===4&&(p[2]==='accounting'&&p[3]==='settings'||GROUP_ARCHIVE_COLLECTIONS.includes(p[2]));}
export function isClosureArchivePath(p){return p.length===4&&(p[2]==='accounting'&&p[3]==='closure'||p[2]==='accountingClosureHistory');}
export function closureTime(v){check(plain(v)&&Object.keys(v).every(k=>['seconds','nanoseconds','type'].includes(k))&&Number.isSafeInteger(v.seconds)&&v.seconds>=-62135596800&&v.seconds<=253402300799&&Number.isInteger(v.nanoseconds)&&v.nanoseconds>=0&&v.nanoseconds<1e9,'정산 기록 시각 확인');return {seconds:v.seconds,nanoseconds:v.nanoseconds};}
const compareTime=(a,b)=>a.seconds-b.seconds||a.nanoseconds-b.nanoseconds;
export function normalizedClosure(d){return {...d,startedAt:closureTime(d.startedAt),closedAt:closureTime(d.closedAt)};}
export function normalizedClosureHistory(d){return {...d,closure:normalizedClosure(d.closure),reopenedAt:closureTime(d.reopenedAt)};}
function checkClosure(d,c){check(keys(d,['state','token','recordedBy','startedAt','snapshot','closedAt'])&&d.state==='closed'&&id(d.token)&&(d.recordedBy==='master'||d.recordedBy===c.treasurerId),'확정 기록 형식 확인');const s=d.snapshot;check(keys(s,['sourceHash','common','fundPersonal','fundBalance','participantCount','recordCount'])&&typeof s.sourceHash==='string'&&/^[a-f0-9]{64}$/.test(s.sourceHash)&&[s.common,s.fundPersonal].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12)&&s.fundBalance===0&&s.participantCount===c.participantIds.length&&Number.isSafeInteger(s.recordCount)&&s.recordCount>=0,'확정 결과 확인');check(compareTime(closureTime(d.startedAt),closureTime(d.closedAt))<=0,'확정 시각 순서 확인');}
export function inspectClosureArchive(records,c){
 const entries=records.filter(r=>isClosureArchivePath(r.path));if(!entries.length)return null;
 check(c?.locked,'확정 기록의 공동 장부 설정 누락');const seen=new Set(),history=[];let current=null;
 for(const r of entries){const d=r.data;if(r.path[2]==='accounting'){checkClosure(d,c);current=normalizedClosure(d);}else{check(keys(d,['closure','reason','reopenedBy','reopenedAt'])&&d.reopenedBy==='master'&&typeof d.reason==='string'&&d.reason.trim()&&d.reason.length<=160,'재개방 사유 확인');checkClosure(d.closure,c);check(d.closure.token===r.path[3],'확정 이력 ID 확인');const h=normalizedClosureHistory(d);check(compareTime(h.closure.closedAt,h.reopenedAt)<=0,'재개방 시각 확인');history.push(h);}
 const token=r.path[2]==='accounting'?d.token:d.closure.token;check(!seen.has(token),'확정 작업 번호 중복');seen.add(token);}
 history.sort((a,b)=>compareTime(a.closure.startedAt,b.closure.startedAt));for(let i=1;i<history.length;i++)check(compareTime(history[i-1].reopenedAt,history[i].closure.startedAt)<=0,'확정 이력 순서 확인');if(current&&history.length)check(compareTime(history.at(-1).reopenedAt,current.startedAt)<=0,'현재 확정 이력 순서 확인');
 return {current,history};
}
export async function verifyArchivedClosure(records){
 const c=records.find(r=>r.path[2]==='accounting'&&r.path[3]==='settings')?.data,closure=inspectClosureArchive(records,c);if(!closure?.current)return;
 const rows=k=>records.filter(r=>r.path.length===4&&r.path[2]===k).map(r=>({...r.data,id:r.path[3]}));
 const data={legacyExpenses:rows('expenses'),classifications:rows('accountingClassifications').map(({id,...d})=>d),expenses:rows('accountingExpenses'),transfers:rows('accountingTransfers'),expenseVoids:rows('accountingExpenseVoids'),transferVoids:rows('accountingTransferVoids')};
 exact(await finalizationSnapshot(c,data),closure.current.snapshot,'현재 확정 결과와 백업 원본이 일치하지 않습니다.');
}
export function inspectGroupArchive(records,{memberIds=null}={}){
 const root=records.find(r=>r.path.length===2)?.data;
 const cfg=records.find(r=>r.path.length===4&&r.path[2]==='accounting'&&r.path[3]==='settings')?.data;
 const groupRows=records.filter(r=>isGroupArchivePath(r.path)||isClosureArchivePath(r.path));
 if(!groupRows.length)return null;
 check(cfg&&root,'공동정산 설정 또는 여행 원본 누락');
 check(keys(cfg,['schema','policy','participantIds','labels','treasurerId','locked'])&&cfg.schema===1&&typeof cfg.locked==='boolean','공동정산 설정 형식 확인');
 const p=accountingPolicy(cfg.policy);exact(p,cfg.policy,'공동정산 설정 원본 확인');check(p.shared,'공동정산 사용 설정 확인');
 const ids=cfg.participantIds;
 check(Array.isArray(ids)&&ids.length>=1&&ids.length<=1000&&ids.length===root.people&&ids.every(id)&&new Set(ids).size===ids.length,'원래 참가자 정보 확인');
 check(keys(cfg.labels,ids)&&ids.every(i=>typeof cfg.labels[i]==='string'&&cfg.labels[i].trim()&&cfg.labels[i].length<=80),'원래 참가자 이름 확인');
 check((p.fund?['master',...ids]:['','master',...ids]).includes(cfg.treasurerId),'원래 총무 확인');
 const allowed=new Set(['master',...ids,...(cfg.treasurerId?[cfg.treasurerId]:[])]),manager=a=>a==='master'||a===cfg.treasurerId;
 if(memberIds!==null){const members=new Set(['master',...memberIds]);check([...allowed].every(i=>members.has(i)),'복원 대상 그룹에서 원래 참가자 확인 필요');}
 const rows=k=>records.filter(r=>r.path.length===4&&r.path[2]===k).map(r=>({...r.data,id:r.path[3]}));
 const legacy=rows('expenses'),shared=rows('accountingExpenses'),transfers=rows('accountingTransfers'),classification=rows('accountingClassifications'),ev=rows('accountingExpenseVoids'),tv=rows('accountingTransferVoids');
 check(cfg.locked||groupRows.length===1,'준비 상태에 공동 정산 기록이 있습니다.');
 for(const r of shared){
  const {id:recordId,...raw}=r;check(allowed.has(raw.recordedBy)&&['confirmed','pending','rejected'].includes(raw.approval),'공동 지출 작성자·상태 확인');
  const fx=raw.fx===undefined?null:fxMatchesAmount(raw.fx,raw.amount);
  const initial={...raw,...(fx?{fx:{payment:fx.payment,history:[]}}:{})};
  const expected=sharedExpenseData(initial,{config:cfg,actor:raw.recordedBy,manager:manager(raw.recordedBy)});
  check(raw.approval===expected.approval||expected.approval==='pending'&&['confirmed','rejected'].includes(raw.approval),'공동 지출 확인 이력 확인');
  check(!fx?.history.length||raw.approval==='confirmed','미확정 외화 변경 이력 확인');
  exact(raw,{...expected,approval:raw.approval,...(fx?{fx}:{})},'공동 지출 원본 필드 확인');
 }
 for(const r of transfers){const {id:recordId,...raw}=r;check(manager(raw.recordedBy),'입출금 작성자 확인');exact(raw,transferData(raw,{config:cfg,actor:raw.recordedBy,manager:true}),'입출금 원본 필드 확인');}
 const legacyMap=new Map(legacy.map(r=>[r.id,r]));
 const classificationFields=['sourceId','kind','payerId','beneficiaryId'];
 const meaning=(c,source)=>{check(keys(c,classificationFields),'분류 원본 필드 확인');projectGroupLedger({config:cfg,legacyExpenses:[{...source,archived:false}],classifications:[c]});};
 const labels=[];
 for(const r of classification){const {id:recordId,history,...c}=r;const source=legacyMap.get(recordId);check(c.sourceId===recordId&&source,'분류 대상 원본 누락');meaning(c,source);
  if(history!==undefined){check(Array.isArray(history)&&history.length>=1&&history.length<=8,'분류 이력 확인');let prior=null;for(const h of history){check(keys(h,['kind','payerId','beneficiaryId','reason','recordedBy','date'])&&manager(h.recordedBy)&&date(h.date)&&typeof h.reason==='string'&&h.reason.trim()&&h.reason.length<=160,'분류 이력 원본 확인');const prev={sourceId:recordId,kind:h.kind,payerId:h.payerId,beneficiaryId:h.beneficiaryId};meaning(prev,source);check(!prior||canonical(prior)!==canonical(prev),'분류 이력 중복');prior=prev;}check(canonical(prior)!==canonical(c),'마지막 분류 이력 중복');}
  labels.push({...c,...(history===undefined?{}:{history})});
 }
 function voids(rows,source,expense){const map=new Map(source.map(x=>[x.id,x]));return rows.map(r=>{const {id:recordId,...v}=r,original=map.get(recordId);check(v.sourceId===recordId&&original&&original.archived===false&&(!expense||original.approval==='confirmed')&&manager(v.recordedBy)&&date(v.date),'오입력 정정 원본 확인');exact(v,voidData({sourceId:v.sourceId,reason:v.reason,actor:v.recordedBy,date:v.date}),'오입력 정정 필드 확인');return v;});}
 const expenseVoids=voids(ev,shared,true),transferVoids=voids(tv,transfers,false);
 const projection=cfg.locked?projectGroupLedger({config:cfg,legacyExpenses:legacy,classifications:labels,sharedExpenses:shared,transfers,expenseVoids,transferVoids}):null;
 const closure=inspectClosureArchive(records,cfg);return {records:groupRows.length,locked:cfg.locked,...(closure?{closure:{closed:!!closure.current,historyCount:closure.history.length}}:{}),participants:ids.length,counts:{expenses:shared.length,transfers:transfers.length,classifications:labels.length,expenseVoids:ev.length,transferVoids:tv.length},unclassified:projection?.unclassifiedCount??null,canFinalize:projection?.result.canFinalize??false};
}
