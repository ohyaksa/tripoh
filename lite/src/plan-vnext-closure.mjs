// Trusted verifier, not a browser credential or a production activation mechanism.
// A privileged local emulator fixture may write the returned proof. All ordinary
// clients are denied proof/roster writes. The proof is tied to the exact root revision.
import {projectExtras} from './plan-vnext-extras.mjs';
import {settlementStatus} from './group-settlement-status.mjs';
const fail=m=>{throw Error(m)};
const sameSet=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===new Set(a).size&&b.length===new Set(b).size&&a.length===b.length&&a.every(v=>b.includes(v));
export function buildClosureProof({tripId,root,legacy,roster,items,operatingExpenseIds,opId}){
 if(!root||root.schema!=='tripoh-plan-v2'||root.closed||!Number.isSafeInteger(root.rev)||!legacy||!Number.isSafeInteger(legacy.people)||legacy.archived||legacy.status==='여행완료')fail('여행 상태 확인');
 if(!roster||!Array.isArray(roster.participants)||!Number.isSafeInteger(roster.revision)||roster.tripId!==tripId||roster.groupId!==legacy.groupId||roster.participants.length!==legacy.people||!Array.isArray(operatingExpenseIds)||operatingExpenseIds.length)fail('기존 장부 이행 또는 실제 참가자 확인');
 const x=projectExtras(items);
 if(!x.config||!sameSet(x.config.participants,roster.participants)||x.config.treasurerId!==roster.treasurerId||x.closure?.closed||!x.settlement)fail('정산 참가자·총무 확인');
 const status=settlementStatus({result:x.settlement,unclassifiedCount:x.settlement.unclassified.length});
 if(!status.readyToClose||x.legacyPrototype.length||x.pending.length)fail('미확인 지출 또는 주고받을 돈이 남아 있습니다.');
 const sources=Object.fromEntries(Object.entries(items).filter(([,v])=>['cost','expense','legacyMap','classification','transfer','accountConfig'].includes(v.kind)).sort(([a],[b])=>a.localeCompare(b)).map(([id,v])=>[id,v.op]));
 if(Object.values(sources).some(v=>typeof v!=='string'||!v))fail('원본 변경 이력 확인');
 return {tripId,opId,sourceRevision:root.rev,rosterRevision:roster.revision,groupId:legacy.groupId,people:legacy.people,ready:true,snapshot:{sources,common:x.settlement.common,fundPersonal:x.settlement.fundPersonal,fundBalance:0,paid:true}};
}
// Only run with a trusted transaction adapter bound to the local demo project.
// The adapter must fetch ALL items and legacy expense IDs within the same
// serializable transaction and write the immutable proof, or abort.
export async function prepareIsolatedClosureProof(adapter,tripId,opId){
 if(adapter?.projectId!=='demo-tripoh-g2-003'||adapter.host!=='127.0.0.1:8787'||typeof adapter.transaction!=='function')fail('격리 신뢰 검증기만 허용');
 return adapter.transaction(async tx=>{
  const data=await tx.readAll(tripId);
  const proof=buildClosureProof({...data,tripId,opId});
  await tx.createProof(tripId,opId,proof);
  return proof;
 });
}
