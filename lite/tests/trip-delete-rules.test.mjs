import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {createFirebaseTripDeleteAdapter,executeFirebaseTripDelete} from '../src/firebase-trip-delete.mjs';
const projectId='demo-tripoh-lite';
const host=process.env.FIRESTORE_EMULATOR_HOST;
if(!host||!/^127\.0\.0\.1:|^localhost:/.test(host))throw Error('Only local Firestore emulator allowed');
const claims={email:'master@example.test',email_verified:true,firebase:{sign_in_provider:'google.com'}};
const memberClaims={email:'member@example.test',email_verified:true,firebase:{sign_in_provider:'google.com'}};
const uid='master-test', member='member-test';
const t='del-test-a', other='del-test-b', token='a'.repeat(48), invite='b'.repeat(48);
const path='trips/'+t+'/privateExpenses/missing-member/items/private-1';
const otherPath='trips/'+other+'/privateExpenses/missing-member/items/private-1';
const notice={title:'notice',body:'synthetic',date:'2026-01-01'};
const tokenFor=(user,c)=>[
 Buffer.from(JSON.stringify({alg:'none',typ:'JWT'})).toString('base64url'),
 Buffer.from(JSON.stringify({...c,sub:user,user_id:user,aud:projectId,iss:'https://securetoken.google.com/'+projectId,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),''
].join('.');
let env;
test.before(async()=>{env=await initializeTestEnvironment({projectId,firestore:{rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});});
test.after(async()=>{await env?.cleanup();});
async function seed(){
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore(),b=db.writeBatch(f);
  for(const [p,d] of Object.entries({
   'system/master':{uid},
   ['trips/'+t]:{groupId:'g',status:'계획중',archived:false},
   ['trips/'+other]:{groupId:'g',status:'계획중',archived:false},
   [path]:{memo:'synthetic private'},
   [otherPath]:{memo:'unrelated'},
   ['trips/'+t+'/schedules/missing-schedule/photos/1']:{synthetic:true},
   ['shareRegistry/'+token]:{tripId:t,epoch:0},
   ['sharedTrips/'+token]:{schema:2,active:true},
   ['sharedTrips/'+token+'/guideNotes/1']:{synthetic:true},
   ['guestInvites/'+invite]:{tripId:t,shareToken:token},
   ['guestInvites/'+invite+'/menuOrders/missing-schedule/items/1']:{qty:1},
   'groups/outside':{name:'untouched'},
  }))b.set(db.doc(f,p),d);
  await b.commit();
 });
}
function options(f){return {db,f,session:async()=>({role:'master',uid}),projectId,idToken:async()=>tokenFor(uid,claims),emulatorOrigin:'http://'+host,inventoryProof:async target=>target===t};}
test('rules: isolated master lock; other trip private data denied; member cannot escalate; writes blocked',async()=>{
 await seed();const f=env.authenticatedContext(uid,claims).firestore(), m=env.authenticatedContext(member,memberClaims).firestore();
 const ref=p=>db.doc(f,p);
 await assertFails(db.getDocFromServer(ref(path)));
 await assertFails(db.deleteDoc(ref(path)));
 await assertFails(db.setDoc(db.doc(m,'tripDeletionJobs/'+t),{ownerUid:member,state:'active'}));
 await assertSucceeds(db.setDoc(ref('trips/'+t+'/notices/1'),notice));
 await assertSucceeds(db.setDoc(ref('tripDeletionJobs/'+t),{ownerUid:uid,state:'active'}));
 await assertSucceeds(db.getDocFromServer(ref(path)));
 await assertFails(db.getDocFromServer(ref(otherPath)));
 await assertFails(db.deleteDoc(ref(otherPath)));
 await assertFails(db.setDoc(ref('trips/'+t+'/notices/2'),notice));
 await assertFails(db.deleteDoc(ref('trips/'+t)));
 await assertFails(db.updateDoc(ref('tripDeletionJobs/'+t),{state:'done'}));
 await assertFails(db.updateDoc(ref('tripDeletionJobs/'+t),{ownerUid:member}));
 await assertSucceeds(db.deleteDoc(ref(path)));
});
test('REST diagnostic: token authentication, SDK list and showMissing separately',async()=>{
 await seed();
 const f=env.authenticatedContext(uid,claims).firestore();
 const adapter=createFirebaseTripDeleteAdapter(options(f));
 assert.equal(await adapter.preflight(t),true);
 assert.equal(await adapter.lock(t),true);
 const base='http://'+host+'/v1/projects/'+projectId+'/databases/(default)/documents/';
 const headers={Authorization:'Bearer '+tokenFor(uid,claims)};
 for(const [label,suffix] of [
  ['master get','system/master'],
  ['private exact get',path],
  ['ordinary list','sharedTrips/'+token+'/guideNotes?pageSize=100'],
  ['missing parents unmasked','trips/'+t+'/privateExpenses?showMissing=true&pageSize=100'],
  ['missing parents masked','trips/'+t+'/privateExpenses?showMissing=true&pageSize=100&mask.fieldPaths=__name__']
 ]){
  const r=await fetch(base+suffix,{headers});
  const body=await r.text();
  console.log('REST DIAGNOSTIC',label,r.status,body.slice(0,300));
 }
 const scoped=await fetch(base+'trips/'+t+':runQuery',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({structuredQuery:{from:[{collectionId:'items',allDescendants:true}],select:{fields:[{fieldPath:'__name__'}]}}})});
 console.log('REST DIAGNOSTIC scoped descendant query',scoped.status,(await scoped.text()).slice(0,350));
 // The less-specific query must never be granted even with a valid target lock.
 const groupQuery={structuredQuery:{from:[{collectionId:'items',allDescendants:true}],select:{fields:[{fieldPath:'__name__'}]}}};
 for(const parent of [':runQuery','trips/'+other+':runQuery']){
  const denied=await fetch(base.replace(/\/$/,'')+(parent.startsWith(':')?parent:'/'+parent),{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(groupQuery)});
  assert.equal(denied.status,403,'unscoped or unrelated group query must deny');
 }
 const rows=await db.getDocsFromServer(db.collection(f,'sharedTrips',token,'guideNotes'));
 assert.equal(rows.size,1);
});
test('Firebase CRUD integration: missing parent enumeration and child-first root commit, isolated only',async()=>{
 await seed();const f=env.authenticatedContext(uid,claims).firestore();
 const opts=options(f), args={tripId:t,role:'master',online:true,confirmFirst:async()=>true,confirmSecond:async()=>true};
 const blocked=createFirebaseTripDeleteAdapter({...opts,inventoryProof:null});
 assert.equal(await blocked.preflight(t),false);
 const result=await executeFirebaseTripDelete(args,opts);
 assert.equal(result.cancelled,false);
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore();
  for(const p of ['trips/'+t,path,'trips/'+t+'/schedules/missing-schedule/photos/1','sharedTrips/'+token,'sharedTrips/'+token+'/guideNotes/1','shareRegistry/'+token,'guestInvites/'+invite,'guestInvites/'+invite+'/menuOrders/missing-schedule/items/1'])assert.equal((await db.getDoc(db.doc(f,p))).exists(),false,p);
  for(const p of ['trips/'+other,otherPath,'groups/outside'])assert.equal((await db.getDoc(db.doc(f,p))).exists(),true,p);
  assert.equal((await db.getDoc(db.doc(f,'tripDeletionJobs/'+t))).data().state,'done');
 });
});

test('production linked-only policy: removes completed archived trip with active shares, preserves disconnected legacy and other trip',async()=>{
 await seed();
 const legacyToken='c'.repeat(48),orphanToken='d'.repeat(48);
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore(),b=db.writeBatch(f);
  b.update(db.doc(f,'trips/'+t),{status:'여행완료',archived:true,start:'2020-12-31',shareEpoch:0});
  for(let i=1;i<=10;i++){const key=i.toString(16).padStart(48,'0');b.set(db.doc(f,'shareRegistry/'+key),{tripId:t,epoch:0});b.set(db.doc(f,'sharedTrips/'+key),{schema:2,active:true});}
  b.set(db.doc(f,'sharedTrips/'+legacyToken),{schema:1,active:true});
  b.set(db.doc(f,'sharedTrips/'+orphanToken+'/guideNotes/1'),{synthetic:true});
  await b.commit();
 });
 const f=env.authenticatedContext(uid,claims).firestore();
 const opts={...options(f),inventoryProof:null,linkedOnly:true};
 const args={tripId:t,role:'master',online:true,confirmFirst:async()=>true,confirmSecond:async()=>true};
 const result=await executeFirebaseTripDelete(args,opts);
 assert.equal(result.cancelled,false);
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore();
  for(const p of ['trips/'+t,path,'sharedTrips/'+token,'sharedTrips/'+token+'/guideNotes/1','shareRegistry/'+token,'guestInvites/'+invite])assert.equal((await db.getDoc(db.doc(f,p))).exists(),false,p);
  for(let i=1;i<=10;i++){const key=i.toString(16).padStart(48,'0');for(const p of ['shareRegistry/'+key,'sharedTrips/'+key])assert.equal((await db.getDoc(db.doc(f,p))).exists(),false,p);}
  for(const p of ['trips/'+other,otherPath,'groups/outside','sharedTrips/'+legacyToken,'sharedTrips/'+orphanToken+'/guideNotes/1'])assert.equal((await db.getDoc(db.doc(f,p))).exists(),true,p);
 });
});


test('production linked-only policy: active shared in-progress trip can be deleted without reopening',async()=>{
 await seed();
 await env.withSecurityRulesDisabled(async ctx=>{const f=ctx.firestore();await db.updateDoc(db.doc(f,'trips/'+t),{status:'여행중',start:'2020-01-01',shareEpoch:0});});
 const f=env.authenticatedContext(uid,claims).firestore();
 const result=await executeFirebaseTripDelete({tripId:t,role:'master',online:true,confirmFirst:async()=>true,confirmSecond:async()=>true},{...options(f),inventoryProof:null,linkedOnly:true});
 assert.equal(result.cancelled,false);
 await env.withSecurityRulesDisabled(async ctx=>{const f=ctx.firestore();assert.equal((await db.getDoc(db.doc(f,'trips/'+t))).exists(),false);assert.equal((await db.getDoc(db.doc(f,'sharedTrips/'+token))).exists(),false);assert.equal((await db.getDoc(db.doc(f,'trips/'+other))).exists(),true);});
});
