import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787')throw Error('emulator only');
let env,f,member,anon;const claims=email=>({email,email_verified:true,firebase:{sign_in_provider:'google.com'}});
const start={epoch:'e1',rev:0,state:'open',count:0,total:0,last:'none'};
const rt=(x,t='t')=>db.doc(x,'proofTrips',t),row=(x,i,t='t')=>db.doc(x,'proofTrips',t,'rows',i),share=(x,k)=>db.doc(x,'proofShares',k);
const current=async()=> (await db.getDocFromServer(rt(f))).data();
const add=(i,cents,label='safe',rootPatch={},extra=[])=>{const b=db.writeBatch(f);b.set(row(f,i),{cents,label});for(const j of extra)b.set(row(f,j),{cents,label});b.update(rt(f),{...rootPatch,last:i});return b.commit();};
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-tripoh-g2-003',firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('tests/g3-010-protocol.rules','utf8')}});await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{const x=c.firestore();await db.setDoc(db.doc(x,'system','master'),{uid:'master'});await db.setDoc(rt(x),start);await db.setDoc(rt(x,'other'),start);});f=env.authenticatedContext('master',claims('m@example.test')).firestore();member=env.authenticatedContext('member',claims('b@example.test')).firestore();anon=env.unauthenticatedContext().firestore();});
after(()=>env?.cleanup());
test('I03a bounded ledger atomic delta: reject standalone, inflated, replay, extra row and member',async()=>{
 await assertFails(db.setDoc(row(f,'a'),{cents:120,label:'safe'}));await assertFails(db.updateDoc(rt(f),{rev:1,count:1,total:120,last:'a'}));
 await assertFails(add('a',120,'safe',{rev:1,count:1,total:999}));await assertFails(add('a',120,'safe',{rev:1,count:1,total:120},['hidden']));
 await assertFails(db.setDoc(row(member,'a'),{cents:120,label:'safe'}));await assertFails(db.getDocFromServer(rt(member)));await assertFails(db.getDocsFromServer(db.collection(anon,'proofTrips')));
 await add('a',120,'safe',{rev:1,count:1,total:120});await assertFails(add('a',120,'safe',{rev:2,count:2,total:240}));
 await assertFails(add('b',-1,'safe',{rev:2,count:2,total:119}));await assertFails(add('b',1,'x'.repeat(81),{rev:2,count:2,total:121}));
 await add('b',30,'second',{rev:2,count:2,total:150});assert.deepEqual(await current(),{...start,rev:2,count:2,total:150,last:'b'});
 await assertFails(db.updateDoc(row(f,'a'),{cents:999}));await assertFails(db.updateDoc(rt(f),{rev:3,state:'closed',total:999}));await db.updateDoc(rt(f),{rev:3,state:'closed'});await assertFails(add('c',1,'safe',{rev:4,count:3,total:151}));
});
test('I03b selected projection, field and source equality, anonymous list denied, revocation',async()=>{
 const key='a'.repeat(48),v={t:'t',i:'a',epoch:'e1',rev:3,active:true,label:'safe'};
 await assertFails(db.setDoc(share(f,key),{...v,label:'wrong'}));await assertFails(db.setDoc(share(f,key),{...v,private:'bad'}));await assertFails(db.setDoc(share(f,key),{...v,epoch:'wrong'}));await assertFails(db.setDoc(share(member,key),v));
 await db.setDoc(share(f,key),v);assert.equal((await db.getDocFromServer(share(anon,key))).data().label,'safe');await assertFails(db.getDocsFromServer(db.collection(anon,'proofShares')));
 await assertFails(db.updateDoc(share(anon,key),{active:false}));await db.updateDoc(share(f,key),{active:false});await assertFails(db.getDocFromServer(share(anon,key)));
 await assertFails(db.updateDoc(share(f,key),{active:true}));
});
test('I04a resumable delete sequence: cannot declare completion early, cannot skip row, tombstone held',async()=>{
 await assertFails(db.deleteDoc(rt(f)));await db.updateDoc(rt(f),{rev:4,state:'deleting'});
 await assertFails(db.updateDoc(rt(f),{rev:5,state:'deleted'}));await assertFails(db.deleteDoc(row(f,'a')));await assertFails(db.updateDoc(rt(f),{rev:5,count:1,total:30,last:'a'}));
 const remove=async(i,cents,rev,count,total)=>{const b=db.writeBatch(f);b.delete(row(f,i));b.update(rt(f),{last:i,rev,count,total});return b.commit();};
 await remove('a',120,5,1,30);await assertFails(remove('a',120,6,0,0));assert.equal((await current()).state,'deleting');await assertFails(db.updateDoc(rt(f),{rev:6,state:'deleted'}));
 await remove('b',30,6,0,0);await db.updateDoc(rt(f),{rev:7,state:'deleted'});assert.equal((await current()).state,'deleted');assert.deepEqual((await db.getDocFromServer(rt(f,'other'))).data(),start);await assertFails(db.updateDoc(rt(f),{rev:8,state:'open'}));
});
test('I04b unsupported archive authority denied even for master; no fabricated trust',async()=>{await assertFails(db.setDoc(db.doc(f,'proofRestores','archive'),{signature:'forged',owner:'master',verified:true}));await assertFails(db.setDoc(rt(f,'restored'),start));});
