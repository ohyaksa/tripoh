import {projectGroupLedger} from './group-ledger-source.mjs';
import {settlementStatus} from './group-settlement-status.mjs';
const keys=['legacyExpenses','classifications','expenses','transfers','expenseVoids','transferVoids'];
const ordered=v=>Array.isArray(v)?v.map(ordered):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const canonical=v=>JSON.stringify(ordered(v));
const stableRows=(rows,key)=>rows.slice().sort((a,b)=>String(a[key])<String(b[key])?-1:String(a[key])>String(b[key])?1:0);
export async function finalizationSnapshot(config,data){
 if(!config?.locked||keys.some(k=>!Array.isArray(data?.[k])))throw Error('공동 장부 전체를 확인하세요.');
 const projection=projectGroupLedger({config,legacyExpenses:data.legacyExpenses,classifications:data.classifications,sharedExpenses:data.expenses,transfers:data.transfers,expenseVoids:data.expenseVoids,transferVoids:data.transferVoids});
 const status=settlementStatus(projection);if(!status.readyToClose)throw Error('미확인 지출 또는 주고받을 돈이 남아 있습니다.');
 // Digest only canonical accounting sources, not any device preference or personal ledger.
 const source={config,...Object.fromEntries(keys.map(k=>[k,stableRows(data[k],k==='classifications'?'sourceId':'id')]))};
 const sourceHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(source)))),b=>b.toString(16).padStart(2,'0')).join('');
 return {sourceHash,common:projection.result.common,fundPersonal:projection.result.fundPersonal,fundBalance:0,participantCount:config.participantIds.length,recordCount:keys.reduce((n,k)=>n+data[k].length,0)};
}
