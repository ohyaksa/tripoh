import {sealExpenseDraft,sealRecovery} from './plan-vnext-recovery.mjs';
export async function sealFreshExpenseDraft(u,t,epoch,req,pass){if(!/^[0-9a-f-]{36}$/.test(epoch))throw Error('신규 세대 확인');const inner=await sealExpenseDraft(u,t,req,pass);return sealRecovery({epoch,memberId:u.memberId,inner},pass,'fresh-expense-v2',u.uid,t);}

export async function sealFreshPersonalDraft(uid,t,epoch,key,data,expectedRevision,pass){if(!/^[0-9a-f-]{36}$/.test(epoch)||!/^[-_a-zA-Z0-9]{1,80}$/.test(key)||data.kind!=='record'||typeof data.text!=='string'||data.text.length>2000||data.asset!==''||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('개인 기록 확인');return sealRecovery({epoch,key,data,expectedRevision},pass,'fresh-personal-v2',uid,t);}
