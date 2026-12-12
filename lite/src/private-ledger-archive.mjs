import {fxMatchesAmount,settlementKrw} from './expense-fx.mjs';
export const PRIVATE_ARCHIVE_LIMIT=500,PRIVATE_ARCHIVE_BYTES=4*1024*1024;
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;
export const samePrivate=(a,b)=>JSON.stringify(sort(a))===JSON.stringify(sort(b));
const exactKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function validatePrivateArchive(a,{uid,ownerId,tripId,normalize}){
 if(!exactKeys(a,['format','schema','ownerUid','ownerId','tripId','exportedAt','records'])||a.format!=='tripoh-private-ledger'||a.schema!==1||!uid||a.ownerUid!==uid||a.ownerId!==ownerId||a.tripId!==tripId||!id(ownerId)||!id(tripId)||!Array.isArray(a.records)||a.records.length>PRIVATE_ARCHIVE_LIMIT||typeof a.exportedAt!=='string'||!Number.isFinite(Date.parse(a.exportedAt)))throw Error('본인 계정과 현재 여행의 개인 가계부 백업만 사용할 수 있습니다.');
 if(new TextEncoder().encode(JSON.stringify(a)).length>PRIVATE_ARCHIVE_BYTES)throw Error('개인 백업 용량 제한 초과');
 const seen=new Set();
 for(const r of a.records){if(!exactKeys(r,['id','data'])||!id(r.id)||seen.has(r.id)||!samePrivate(r.data,normalize(r.data)))throw Error('개인 지출 원본 또는 중복 기록 확인');seen.add(r.id);if(r.data.fx)fxMatchesAmount(r.data.fx,r.data.amount);}
 return a;
}
export function privatePrefixes(data){
 if(!data.fx?.history?.length)return [data];
 const p=[...data.fx.history,data.fx.payment];
 return p.map((payment,i)=>({...data,amount:settlementKrw(payment),fx:{payment,history:p.slice(0,i)}}));
}
export function privateRestorePlan(a,existing,context){
 validatePrivateArchive(a,context);const rows=new Map(existing.map(r=>{const {id,...data}=r;return [id,data];}));const plan={missing:0,identical:0,conflicts:0,historyMissing:0,blocked:''};
 for(const r of a.records){if(!rows.has(r.id)){plan.missing++;if(privatePrefixes(r.data).length>1)plan.historyMissing++;continue;}const old=rows.get(r.id);if(samePrivate(old,r.data)){plan.identical++;continue;} // A different live record is never overwritten, even if it resembles a history prefix.
 plan.conflicts++;}
 if(plan.historyMissing)plan.blocked='외화 변경 이력이 있는 누락 기록은 아직 복원할 수 없습니다.';else if(plan.missing>8)plan.blocked='한 번에 누락 기록 8건까지만 복원할 수 있습니다.';return plan;
}
export function createPrivateArchive({db,f,session,normalize}){
 const context=async t=>{const u=await session();const ownerId=u.role==='master'?'master':u.role==='member'?u.memberId:null;if(!u.uid||!id(ownerId)||!id(t))throw Error('본인 계정 확인');return {uid:u.uid,ownerId,tripId:t,normalize};};
 const assertContext=async(c,active)=>{const v=await context(c.tripId);if(!active()||v.uid!==c.uid||v.ownerId!==c.ownerId)throw Error('계정 또는 여행이 변경되었습니다.');};
 const coll=c=>db.collection(f,'trips',c.tripId,'privateExpenses',c.ownerId,'items');
 const ref=(c,id)=>db.doc(f,'trips',c.tripId,'privateExpenses',c.ownerId,'items',id);
 const list=async c=>(await db.getDocsFromServer(coll(c))).docs.map(x=>({...x.data(),id:x.id}));
 const trip=async c=>{const r=await db.getDocFromServer(db.doc(f,'trips',c.tripId));if(!r.exists())throw Error('여행 확인');return r.data();};
 return {
 async export(t,{active=()=>true}={}){const c=await context(t);await trip(c);const rows=await list(c);await assertContext(c,active);const a={format:'tripoh-private-ledger',schema:1,ownerUid:c.uid,ownerId:c.ownerId,tripId:t,exportedAt:new Date().toISOString(),records:rows.map(({id,...data})=>({id,data}))};return validatePrivateArchive(a,c);},
 async inspect(t,a,{active=()=>true}={}){const c=await context(t);validatePrivateArchive(a,c);await trip(c);const rows=await list(c);await assertContext(c,active);return privateRestorePlan(a,rows,c);},
 async restore(t,a,confirmation,{active=()=>true}={}){
 if(confirmation!=='RESTORE_OWN_MISSING_ONLY')throw Error('개인 자료 복원 확인 필요');const c=await context(t);validatePrivateArchive(a,c);const tr=await trip(c);if(tr.archived||tr.status==='여행완료')throw Error('완료·보관 여행은 복원할 수 없습니다.');
 const existing=await list(c),plan=privateRestorePlan(a,existing,c);await assertContext(c,active);if(plan.conflicts)throw Error('내용이 다른 기존 기록이 있습니다. 덮어쓰지 않습니다.');
 // Multi-history restore needs a dedicated staging journal to safely resume. Never write a partial history.
 const missing=a.records.filter(r=>!existing.some(e=>e.id===r.id));if(missing.some(r=>privatePrefixes(r.data).length>1))throw Error('변경 이력이 있는 누락 외화 지출은 단계별 복원 지원이 필요합니다. 아무 기록도 저장하지 않았습니다.');
 // Bounded atomic transaction; avoid partial restoration and Rules access budgets.
 if(missing.length>8)throw Error('현재 한 번에 누락 기록 8건까지만 원자적 복원할 수 있습니다. 아무 기록도 저장하지 않았습니다.');
 await db.runTransaction(f,async tx=>{await assertContext(c,active);const snaps=await Promise.all(missing.map(r=>tx.get(ref(c,r.id))));for(const [i,s] of snaps.entries())if(s.exists()&&!samePrivate(s.data(),missing[i].data))throw Error('복원 중 기록이 변경되었습니다.');for(const [i,r] of missing.entries())if(!snaps[i].exists())tx.set(ref(c,r.id),r.data);});
 await assertContext(c,active);return {restored:missing.length,identical:plan.identical};
 }
 };
}
