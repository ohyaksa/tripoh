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
export function inspectGroupArchive(records,{memberIds=null}={}){
 const root=records.find(r=>r.path.length===2)?.data;
 const cfg=records.find(r=>r.path.length===4&&r.path[2]==='accounting'&&r.path[3]==='settings')?.data;
 const groupRows=records.filter(r=>isGroupArchivePath(r.path));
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
 return {records:groupRows.length,locked:cfg.locked,participants:ids.length,counts:{expenses:shared.length,transfers:transfers.length,classifications:labels.length,expenseVoids:ev.length,transferVoids:tv.length},unclassified:projection?.unclassifiedCount??null,canFinalize:projection?.result.canFinalize??false};
}
