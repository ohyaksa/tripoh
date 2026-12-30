import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import * as db from 'firebase/firestore';
import {createIsolatedAuthority,selectAuthority} from '../src/plan-authority.mjs';
import {buildMigrationManifest,createLocalMigrationFixture} from '../src/plan-migration-local.mjs';
import {connectIsolatedAuthority,connectIsolatedPlan} from '../src/firebase-adapter.mjs';
import {createTravelStore,expenseData,tripData,scheduleData} from '../src/travel-store.mjs';
const projectId='demo-tripoh-g2-003',group='1'.repeat(48),other='2'.repeat(48);
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8787')throw Error('emulator only');
let env;
const ref=(f,...p)=>db.doc(f,...p),trip=tripData({groupId:group,name:'fixture',region:'서울',scope:'domestic',area:'서울',country:'KR',start:'2027-01-01',end:'2027-01-05',people:2,status:'계획중'});
const oldExpense=expenseData({stage:'여행중',cat:'식비',place:'same amount',amount:300},'master');
const schedule=scheduleData({day:1,time:'09:00',place:'fixture',category:'관광',budgetCategory:'기타',budget:0});
const client=(uid='master',role=uid==='master'?'master':'member')=>{
 const f=env.authenticatedContext(uid,{email:uid+'@example.test',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();
 const session=async()=>({uid,role,email:uid+'@example.test',groupId:uid==='out'?other:group,memberId:uid==='member'?'3'.repeat(48):'4'.repeat(48)});
 return {f,session,gate:createIsolatedAuthority({db,f,session}),legacy:createTravelStore({db,f,session,randomId:()=> 'fixture-expense'})};
};
const admin=async fn=>{let result;await env.withSecurityRulesDisabled(async c=>{result=await fn(c.firestore());});return result;};
const svc=fn=>admin(f=>fn(createLocalMigrationFixture({db,f}),f));
const seed=(t,extra={})=>admin(f=>db.setDoc(ref(f,'trips',t),{...trip,...extra}));
const read=(f,...p)=>db.getDocFromServer(ref(f,...p));
before(async()=>{
 env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules:readFileSync('firestore.g3.rules','utf8')}});
 await env.clearFirestore();await admin(async f=>{
  await db.setDoc(ref(f,'system','master'),{uid:'master'});
  for(const g of [group,other])await db.setDoc(ref(f,'groups',g),{name:'fixture'});
  for(const [u,g,mid] of [['member',group,'3'],['out',other,'4']])await db.setDoc(ref(f,'members',u+'@example.test'),{email:u+'@example.test',name:u,groupId:g,memberId:mid.repeat(48),uid:u,active:true});
 });
});
after(async()=>env?.cleanup());
test('G3-I01 selector denies unknown/mixed, invalid state and non-local connection',async()=>{
 assert.deepEqual(selectAuthority(null,null),{state:'LEGACY',epoch:0,writable:true});
 assert.throws(()=>selectAuthority(null,{schema:'tripoh-plan-v2'}));
 assert.throws(()=>selectAuthority({state:'UNKNOWN',epoch:1,actor:'x',op:'op'},null));
 assert.throws(()=>createIsolatedAuthority({db,f:{app:{options:{projectId:'other'}}},session:async()=>({})}));
 const a=client();await seed('legacy');await seed('mixed');
 await admin(f=>db.setDoc(ref(f,'planVNextTrips','mixed'),{schema:'tripoh-plan-v2',rev:0,op:'seed',closed:false}));
 assert.equal((await a.gate.resolve('legacy')).state,'LEGACY');
 await assert.rejects(()=>a.gate.resolve('mixed'));
 const adapter=await connectIsolatedAuthority({db,f:a.f,session:a.session,randomId:()=> 'id'});
 assert.equal((await adapter.listTrips()).find(t=>t.id==='mixed').authority.state,'UNKNOWN');
 await assertFails(db.setDoc(ref(a.f,'trips','mixed','schedules','x'),schedule));
});
test('G3-I02 true Rules freeze denies spoof, direct old writes, bundled bypass, staged reads and other group',async()=>{
 const a=client(),m=client('member'),out=client('out');await seed('freeze');
 const source=ref(a.f,'trips','freeze','schedules','old');
 await assertSucceeds(db.setDoc(source,schedule));
 await assert.rejects(()=>m.gate.freeze('freeze','bad'));
 await assert.rejects(()=>out.gate.resolve('freeze'));
 const bad=db.writeBatch(a.f);bad.set(ref(a.f,'planAuthorities','freeze'),{state:'FROZEN',epoch:1,actor:'master',op:'bad',frozenAt:db.serverTimestamp()});bad.set(ref(a.f,'trips','freeze','schedules','injected'),schedule);await assertFails(bad.commit());
 assert.equal((await a.gate.freeze('freeze','freeze1')).state,'FROZEN');
 assert.equal((await a.gate.freeze('freeze','freeze1')).state,'FROZEN');
 assert.equal((await m.gate.resolve('freeze')).writable,false);
 await assertFails(db.setDoc(ref(a.f,'trips','freeze','expenses','old'),oldExpense));
 await assertFails(db.updateDoc(source,{memo:'blocked'}));
 await assertFails(db.setDoc(ref(a.f,'restoreJobs','freeze'),{ownerUid:'master',state:'open'}));
 await assertFails(db.setDoc(ref(a.f,'tripDeletionJobs','freeze'),{ownerUid:'master',state:'active'}));
 await assertFails(db.updateDoc(ref(a.f,'planAuthorities','freeze'),{state:'CANONICAL'}));
 await assertFails(db.setDoc(ref(a.f,'planVNextTrips','freeze'),{schema:'tripoh-plan-v2',rev:0,op:'forged',closed:false}));
 await admin(f=>db.setDoc(ref(f,'planVNextTrips','freeze','items','secret'),{kind:'record',text:'staged'}));
 await assertFails(read(a.f,'planVNextTrips','freeze','items','secret'));
 await assertFails(read(m.f,'planVNextTrips','freeze','items','secret'));
 await assertFails(read(a.f,'planMigrationStages','freeze'));
});
test('G3-I03 same-value original IDs distinct, immutable deterministic digest, stale and collisions denied',async()=>{
 const a=client();await seed('map');await admin(async f=>{for(const k of ['one','two'])await db.setDoc(ref(f,'trips','map','expenses',k),oldExpense);});
 await a.gate.freeze('map','mapop');
 const draft=await svc(s=>s.dryRun('map'));
 assert.equal(draft.sourceCount,2);assert.equal(draft.entries[0].sourceDigest,draft.entries[1].sourceDigest);assert.notEqual(draft.entries[0].targetId,draft.entries[1].targetId);
 assert.equal(draft.requiresExplicitMapping,true);
 assert.throws(()=>buildMigrationManifest('map',trip,[{path:'trips/map/expenses/one',data:oldExpense},{path:'trips/map/expenses/one',data:oldExpense}]));
 assert.throws(()=>buildMigrationManifest('map',trip,[{path:'trips/other/expenses/one',data:oldExpense}]));
 await svc(s=>assert.rejects(()=>s.stage('map','wrong')));
 const staged=await svc(s=>s.stage('map',draft.manifestDigest));assert.equal(staged.replayed,false);
 assert.equal((await svc(s=>s.stage('map',draft.manifestDigest))).replayed,true);
 assert.equal((await a.gate.resolve('map')).state,'STAGED_VERIFIED');
 await svc(s=>assert.rejects(()=>s.activateEmptyFixture('map',draft.manifestDigest)));
 await admin(async f=>{assert.equal((await read(f,'trips','map','expenses','one')).data().amount,300);assert.equal((await read(f,'planVNextTrips','map')).exists(),false);});
 // Admin fixture simulates changed source despite frozen Rules; stale manifest must stop.
 await admin(f=>db.updateDoc(ref(f,'trips','map','expenses','one'),{amount:301}));
 await svc(s=>assert.rejects(()=>s.stage('map',draft.manifestDigest)));
});
test('G3-I04 unknown/private path blocks before staging; rollback restores only prepublish state',async()=>{
 const a=client();await seed('private');await admin(f=>db.setDoc(ref(f,'trips','private','privateExpenses','owner','items','x'),{secret:'fixture'}));
 await a.gate.freeze('private','privateop');await svc(s=>assert.rejects(()=>s.dryRun('private')));await svc(s=>s.rollback('private'));assert.equal((await a.gate.resolve('private')).state,'LEGACY');
 await seed('rollback');await a.gate.freeze('rollback','r1');const d=await svc(s=>s.dryRun('rollback'));
 await svc(s=>s.stage('rollback',d.manifestDigest));await svc(s=>s.rollback('rollback'));
 assert.equal((await a.gate.resolve('rollback')).state,'LEGACY');assert.equal((await a.gate.resolve('rollback')).epoch,2);
 await assertSucceeds(db.setDoc(ref(a.f,'trips','rollback','schedules','new'),schedule));await assert.rejects(()=>a.gate.freeze('rollback','r1'));assert.equal((await a.gate.freeze('rollback','r2')).epoch,3);
});
test('G3-I05 empty fixture bootstrap atomic; canonical legitimate write, legacy denied, no rollback after publish',async()=>{
 const a=client();const creator=createTravelStore({db,f:a.f,session:a.session,randomId:()=> 'bootstrap'});assert.equal(await creator.createTrip(trip),'bootstrap');await a.gate.freeze('bootstrap','boot');
 const d=await svc(s=>s.dryRun('bootstrap'));assert.equal(d.sourceCount,0);
 await svc(s=>assert.rejects(()=>s.activateEmptyFixture('bootstrap',d.manifestDigest)));
 await svc(s=>s.stage('bootstrap',d.manifestDigest));await svc(s=>s.activateEmptyFixture('bootstrap',d.manifestDigest));
 const resolved=await a.gate.resolve('bootstrap');assert.equal(resolved.state,'CANONICAL');assert.equal(resolved.revision,0);
 const api=connectIsolatedPlan({db,f:a.f,session:a.session,randomId:()=> 'new'}).planVNext;
 const saved=await api.saveSchedule('bootstrap',{expectedRevision:0,opId:'save1',scheduleId:'n_one',input:schedule});assert.equal(saved.revision,1);assert.equal((await svc(s=>s.activateEmptyFixture('bootstrap',d.manifestDigest))).replayed,true);assert.equal((await a.gate.resolve('bootstrap')).revision,1);
 await assertFails(db.setDoc(ref(a.f,'trips','bootstrap','schedules','legacy'),schedule));
 await assertFails(db.setDoc(ref(a.f,'trips','bootstrap','expenses','legacy'),oldExpense));
 await svc(s=>assert.rejects(()=>s.rollback('bootstrap')));
 assert.equal((await a.gate.resolve('bootstrap')).revision,1);
});
test('G3-I06 current master revocation and account change fail closed, source retained',async()=>{
 const a=client();await seed('revoked');await a.gate.freeze('revoked','rev');
 await admin(f=>db.updateDoc(ref(f,'system','master'),{uid:'other-master'}));
 try{await svc(s=>assert.rejects(()=>s.dryRun('revoked')));await assert.rejects(()=>a.gate.resolve('revoked'));}
 finally{await admin(f=>db.updateDoc(ref(f,'system','master'),{uid:'master'}))}
 let n=0;const shifting=createIsolatedAuthority({db,f:a.f,session:async()=>({uid:++n===1?'master':'other',role:'master'})});
 await assert.rejects(()=>shifting.resolve('revoked'));
});

test('G3-I07 bound guest and share paths work before freeze and fail afterward',async()=>{
 const a=client(),guest=env.unauthenticatedContext().firestore(),key='a1'.repeat(24),token='a2'.repeat(24),participant='a3'.repeat(24),t='guest';
 await seed(t);await admin(async f=>{
  await db.setDoc(ref(f,'trips',t,'schedules','s1'),{...schedule,budgetCategory:'식당'});
  await db.setDoc(ref(f,'trips',t,'menus','s1'),{open:true});
  await db.setDoc(ref(f,'trips',t,'menus','s1','items','item1'),{name:'fixture',price:100,enabled:true});
  await db.setDoc(ref(f,'shareRegistry',token),{tripId:t,epoch:0});
  await db.setDoc(ref(f,'sharedTrips',token),{schema:2,active:true,trip:{name:'fixture',region:'서울',start:'2027-01-01',end:'2027-01-05',scope:'domestic'},schedules:[],expenses:[],notices:[],stats:{},photoKeys:[],updatedAt:db.Timestamp.now()});
  await db.setDoc(ref(f,'sharedTrips',token,'guestMenus','s1'),{place:'fixture',day:1,time:'09:00',open:true,items:[{id:'item1',name:'fixture',price:100,enabled:true}]});
  await db.setDoc(ref(f,'guestInvites',key),{tripId:t,shareToken:token,participantId:participant,name:'fixture',active:true,epoch:0});
 });
 await assertSucceeds(db.updateDoc(ref(guest,'guestInvites',key),{acceptedAt:db.serverTimestamp()}));
 const order=ref(guest,'guestInvites',key,'menuOrders','s1','items','item1');await assertSucceeds(db.setDoc(order,{qty:1}));
 await a.gate.freeze(t,'guestfreeze');await assertFails(db.updateDoc(order,{qty:2}));
 await assertFails(db.deleteDoc(ref(a.f,'shareRegistry',token)));await assertFails(db.updateDoc(ref(a.f,'sharedTrips',token),{active:false}));
 assert.equal((await read(guest,'guestInvites',key,'menuOrders','s1','items','item1')).data().qty,1);
 await svc(s=>assert.rejects(()=>s.dryRun(t)));
});
test('G3-I08 strict canonical common writes and 8-edit capacity in synthetic trip',async()=>{
 const a=client();await seed('capacity');await a.gate.freeze('capacity','cap');
 const d=await svc(s=>s.dryRun('capacity'));await svc(s=>s.stage('capacity',d.manifestDigest));await svc(s=>s.activateEmptyFixture('capacity',d.manifestDigest));
 const api=connectIsolatedPlan({db,f:a.f,session:a.session,randomId:()=> 'new'}).planVNext;
 const items=Object.fromEntries(Array.from({length:8},(_,i)=>['n_'+i,{kind:'single',row:{...schedule,time:'09:0'+i}}]));
 assert.equal((await api.commit('capacity',{items,expectedRevision:0,opId:'eight'})).revision,1);
 const patches=Object.keys(items).map((id,i)=>({id,fields:{time:'10:0'+i}}));
 assert.equal((await api.applySchedulePatches('capacity',{patches,expectedRevision:1,opId:'patch8'})).revision,2);
 assert.equal((await api.readPlan('capacity')).schedules.length,8);
});
