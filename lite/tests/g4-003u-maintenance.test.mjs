import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDocFromServer,deleteDoc,updateDoc,writeBatch,collection,getDocs} from 'firebase/firestore';
import {createLoopbackTrustedTransport,guardTrustedReadOnly} from '../src/plan-trusted-transport.mjs';
import {createFirstRunBootstrap} from '../tools/g4-first-run.mjs';
import {DEMO_MARKER} from '../src/g4-target.mjs';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('loopback only');
let env,master,member,guest;
const claims={email_verified:true,email:'owner@example.test',firebase:{sign_in_provider:'google.com'}};
const raw=createLoopbackTrustedTransport(),ro=guardTrustedReadOnly(raw);
const paths=['system/master','groups/g','members/member@example.test','trips/t','trips/t/schedules/s','trips/t/expenses/e','sharedTrips/s','guestInvites/k','tripDeletionJobs/t','planVNextTrips/t/items/i'];
before(async()=>{
 env=await initializeTestEnvironment({projectId:DEMO_MARKER.projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g4-maintenance.rules','utf8')}});
 await env.clearFirestore();
 master=env.authenticatedContext('owner',claims).firestore();
 member=env.authenticatedContext('member',{...claims,email:'member@example.test'}).firestore();
 guest=env.unauthenticatedContext().firestore();
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();for(const p of paths)await setDoc(doc(f,p),p==='system/master'?{uid:'owner'}:{fixture:true});});
});
after(async()=>await env?.cleanup());
test('U01 maintenance denies all direct client writes including owner, member and anonymous guest',async()=>{
 for(const f of [master,member,guest])for(const p of paths){
  await assertFails(setDoc(doc(f,p),{replay:true}));
  await assertFails(deleteDoc(doc(f,p)));
 }
 await assertFails(setDoc(doc(master,'trips/new'),{new:true}));
 await assertFails(updateDoc(doc(master,'system/master'),{uid:'other'}));
});
test('U02 maintenance denies old queue/batch replay atomically, direct reads and public sharing',async()=>{
 const b=writeBatch(master);b.set(doc(master,'trips/new'),{x:1});b.update(doc(master,'trips/t/schedules/s'),{replay:true});await assertFails(b.commit());
 await assertFails(getDocFromServer(doc(master,'system/master')));
 await assertFails(getDocs(collection(guest,'sharedTrips')));
 await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();assert.equal((await getDocFromServer(doc(f,'trips/new'))).exists(),false);assert.deepEqual((await getDocFromServer(doc(f,'trips/t/schedules/s'))).data(),{fixture:true});});
});
test('U03 trusted read-only capability can inventory while clients locked, blocks commit/transaction/wrong list body before transport',async()=>{
 const b=createFirstRunBootstrap({transport:ro,verifyExistingMaster:async()=>({uid:'owner',role:'master',target:DEMO_MARKER})});
 const r=await b.inspectReset();assert.equal(r.resetCandidates,9);assert.equal(r.masterReplaced,1);
 for(const [p,body] of [['/documents:commit',{writes:[]}],['/documents:beginTransaction',{}],['/documents:rollback',{}],['/documents:runQuery',{}],['/documents/system/master',{}],['/documents:listCollectionIds',{pageSize:100,extra:true}]]){
  await assert.rejects(()=>ro.call(p,body),/신뢰 DB 대상/);
 }
 await assert.rejects(()=>ro.call('/documents:commit'),/신뢰 DB 대상/);
 assert.deepEqual((await raw.call('/documents/system/master')).fields,{uid:{stringValue:'owner'}});
});
