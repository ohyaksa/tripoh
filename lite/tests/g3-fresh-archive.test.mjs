import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatePlanArchive} from '../src/plan-vnext-recovery.mjs';
const ordered=v=>Array.isArray(v)?v.map(ordered):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const build=async data=>({format:'tripoh-vnext-archive',version:1,owner:'master',trip:'fresh',scope:'shared',data,digest:Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(ordered(data))))).toString('hex')});
test('G3-005-08 correct digest cannot reintroduce retired timing via backup or operation receipt',async()=>{
 const item={kind:'single',row:{day:1,time:'09:00',manualMins:15,manualKm:2,timeFixed:true,done:true},rev:1,op:'op1'};
 const data={root:{schema:'tripoh-plan-v2',rev:1,op:'op1',closed:false},items:{n_one:item},ops:{op1:{rev:1,expected:0,ids:['n_one'],items:{n_one:item}}},orders:{}};
 await validatePlanArchive(await build(data));
 for(const field of ['durationMinutes','bufferMinutes']){
  const d=structuredClone(data);d.items.n_one.row[field]=0;d.ops.op1.items.n_one.row[field]=0;await assert.rejects(async()=>validatePlanArchive(await build(d)),/구형 백업/);
  const h=structuredClone(data);h.ops.op1.before={n_one:{[field]:null}};await assert.rejects(async()=>validatePlanArchive(await build(h)),/구형 백업/);
 }
});
