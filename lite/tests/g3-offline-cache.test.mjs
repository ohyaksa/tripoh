import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {posix} from 'node:path';
import {expenseData as online} from '../src/travel-store.mjs';
import {expenseData as pure} from '../src/travel-expense-data.mjs';
import {makeDraft} from '../src/offline-queue.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('G3-B-01 graph: offline static dependencies fully precached, no online DB/auth module or live HTML',()=>{
 const sw=read('sw.mjs'),assets=new Set([...sw.split('const entry=')[0].matchAll(/'(src\/[^']+\.mjs)'/g)].map(m=>m[1]));
 const visited=new Set();
 const visit=p=>{if(visited.has(p))return;visited.add(p);assert.ok(assets.has(p),'uncached '+p);assert.ok(!/plan-vnext|travel-store|firebase/.test(p));for(const m of read(p).matchAll(/(?:from\s*|import\s*)['"](\.\/[^'"]+\.mjs)(?:\?[^'"]*)?['"]/g))visit(posix.join(posix.dirname(p),m[1]));};
 visit('src/offline-view.mjs');assert.ok(visited.has('src/travel-expense-data.mjs'));assert.ok(!assets.has('src/travel-store.mjs'));assert.match(sw,/length:150/);
 assert.match(sw,/multi-014-offline/);assert.match(read('src/pwa-shell.mjs'),/multi-014-offline/);assert.match(read('index.html'),/pwa-shell\.mjs\?online=multi-014-offline/);
});
test('G3-B-02 one canonical expense validator used by online and offline; no author injection',()=>{
 assert.equal(online,pure);const scope={projectId:'demo-tripoh-lite',kind:'member',localId:'uid1',tripId:'trip1'};
 const input={stage:'travel',cat:'식비',place:'fixture',amount:1234,scheduleId:'s1',spentDate:'2027-01-02',spentTime:'11:30',authorMemberId:'forged',receipts:['none']};
 const expected=pure(input,'member');const {authorMemberId,...fields}=expected;
 assert.deepEqual(makeDraft(scope,{kind:'expense-create',payload:input},{now:100,opId:'fixture'}).payload,fields);assert.equal(authorMemberId,'member');
 for(const v of [-1,1.2,Infinity])assert.throws(()=>makeDraft(scope,{kind:'expense-create',payload:{...input,amount:v}},{now:100,opId:'fixture'}));
});
